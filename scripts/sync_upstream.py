#!/usr/bin/env python3
"""Sync DJ rules & DSP engine updates from upstream Coxaexs/hoffle-ai-dj.

How it works:
  1. Reads `.upstream-sync.json` to find the upstream repo, branch, tracked
     engine modules, and `last_synced_sha`.
  2. Fetches upstream (via `--upstream-dir`, `UPSTREAM_TOKEN`, or local git/SSH).
  3. For each tracked module that changed between `last_synced_sha` and `HEAD`:
       - Rewrites top-level engine imports to package-relative imports
         (`from . import ...` / `from .. import config`) on BOTH base & head.
       - Performs a true 3-way merge (`git merge-file`) against our local
         `backend/engine/<file>` so Studio-specific adaptations (macOS/Windows
         Rubber Band, Apple MPS, Windows subprocess flags, local file matching)
         are preserved cleanly.
       - Scans every merged file for secrets/tokens before keeping it.
  4. Updates `.upstream-sync.json` when all files merge cleanly, and optionally
     writes a Markdown PR summary via `--write-pr-body`.

Usage:
  python scripts/sync_upstream.py --check
  python scripts/sync_upstream.py --upstream-dir /path/to/hoffle-ai-dj
  UPSTREAM_TOKEN=ghp_... python scripts/sync_upstream.py --write-pr-body pr.md
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
STATE_FILE = ROOT / ".upstream-sync.json"
ENGINE_DIR = ROOT / "backend" / "engine"

SECRET_RE = re.compile(
    rb"BEGIN [A-Z ]*PRIVATE KEY|gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}"
    rb"|AIza[0-9A-Za-z_-]{35}|\bsk-[A-Za-z0-9_-]{24,}|xox[bap]-[A-Za-z0-9-]{10,}"
    rb"|\bAKIA[0-9A-Z]{16}\b|discord(?:app)?\.com/api/webhooks/\d"
)


def _run(cmd: list[str], cwd: Path | None = None, check: bool = True) -> subprocess.CompletedProcess:
    return subprocess.run(
        cmd,
        cwd=str(cwd) if cwd else None,
        capture_output=True,
        text=True,
        check=check,
        encoding="utf-8",
        errors="replace",
    )


def rewrite_imports(source: str, module_names: set[str]) -> str:
    """Convert upstream flat bot imports to Studio's `backend.engine` relative imports."""
    lines = source.splitlines(keepends=True)
    out: list[str] = []
    mod_alt = "|".join(sorted(re.escape(m) for m in module_names))

    # Matches: `import realdj`, `import realdj as rdj`, `import djbrain, stations`
    re_plain_import = re.compile(
        rf"^(\s*)import\s+((?:(?:{mod_alt})(?:\s+as\s+\w+)?(?:\s*,\s*)?)+)(\s*(?:#.*)?)$"
    )
    # Matches: `from realdj import foo, bar`
    re_from_import = re.compile(rf"^(\s*)from\s+({mod_alt})\s+import\s+(.*)$")
    # Matches: `import config` / `from config import ...`
    re_config_import = re.compile(r"^(\s*)import\s+config(\s+as\s+\w+)?(\s*(?:#.*)?)$")
    re_from_config = re.compile(r"^(\s*)from\s+config\s+import\s+(.*)$")

    for line in lines:
        nl = "\n" if line.endswith("\n") else ""
        body = line[:-1] if nl else line

        m = re_plain_import.match(body)
        if m:
            indent, mods, comment = m.groups()
            out.append(f"{indent}from . import {mods.strip()}{comment}{nl}")
            continue

        m = re_from_import.match(body)
        if m:
            indent, mod, rest = m.groups()
            out.append(f"{indent}from .{mod} import {rest}{nl}")
            continue

        m = re_config_import.match(body)
        if m:
            indent, alias, comment = m.groups()
            alias = alias or ""
            out.append(f"{indent}from .. import config{alias}{comment}{nl}")
            continue

        m = re_from_config.match(body)
        if m:
            indent, rest = m.groups()
            out.append(f"{indent}from ..config import {rest}{nl}")
            continue

        out.append(line)
    return "".join(out)


def _git_show(repo: Path, rev: str, path: str) -> str | None:
    proc = _run(["git", "show", f"{rev}:{path}"], cwd=repo, check=False)
    if proc.returncode != 0:
        return None
    return proc.stdout


def _find_upstream_path(repo: Path, rev: str, filename: str) -> str | None:
    """Locate filename at repo root or under a subdirectory like `booth/`, `bot/` or `engine/`."""
    for candidate in (f"booth/{filename}", filename, f"bot/{filename}", f"engine/{filename}"):
        if _git_show(repo, rev, candidate) is not None:
            return candidate
    return None


def _clone_upstream(repo_slug: str, branch: str, token: str | None) -> tuple[Path, Path]:
    tmp_root = Path(tempfile.mkdtemp(prefix="hoffle-upstream-"))
    clone_dir = tmp_root / "upstream"
    if token:
        url = f"https://x-access-token:{token}@github.com/{repo_slug}.git"
    else:
        # Prefer SSH locally when available, else HTTPS
        url = f"https://github.com/{repo_slug}.git"
    proc = _run(["git", "clone", "--branch", branch, url, str(clone_dir)], check=False)
    if proc.returncode != 0 and not token:
        ssh_url = f"git@github.com:{repo_slug}.git"
        proc = _run(["git", "clone", "--branch", branch, ssh_url, str(clone_dir)], check=False)
    if proc.returncode != 0:
        shutil.rmtree(tmp_root, ignore_errors=True)
        # Never leak token in error output
        err = proc.stderr.replace(token, "***") if token else proc.stderr
        raise RuntimeError(f"Could not clone upstream {repo_slug}: {err.strip()}")
    return tmp_root, clone_dir


def main() -> int:
    parser = argparse.ArgumentParser(description="Sync DJ engine rules from upstream hoffle-ai-dj")
    parser.add_argument("--upstream-dir", type=Path, help="Use an existing local clone of hoffle-ai-dj")
    parser.add_argument("--token", default=os.environ.get("UPSTREAM_TOKEN", ""), help="GitHub token for private upstream")
    parser.add_argument("--check", action="store_true", help="Dry-run: show pending upstream changes without modifying files")
    parser.add_argument("--write-pr-body", type=Path, help="Write Markdown summary for GitHub PR")
    parser.add_argument("--no-update-state", action="store_true", help="Do not update .upstream-sync.json")
    args = parser.parse_args()

    state = json.loads(STATE_FILE.read_text(encoding="utf-8"))
    repo_slug = state["upstream_repo"]
    branch = state.get("upstream_branch", "main")
    base_sha = state["last_synced_sha"]
    tracked = list(state["tracked_files"])
    # Scripts in a subdirectory (dj_moves/) run as a process of their own and import each other flat: kept as they are.
    module_names = {Path(f).stem for f in tracked if "/" not in f}

    tmp_root: Path | None = None
    try:
        if args.upstream_dir:
            upstream = args.upstream_dir.expanduser().resolve()
            if not (upstream / ".git").is_dir():
                print(f"Error: {upstream} is not a git repository.", file=sys.stderr)
                return 2
        else:
            tmp_root, upstream = _clone_upstream(repo_slug, branch, args.token or None)

        head_sha = _run(["git", "rev-parse", "HEAD"], cwd=upstream).stdout.strip()
        if head_sha == base_sha:
            print(f"Already up to date with {repo_slug}@{head_sha[:10]}.")
            return 0

        # List commits between base_sha and HEAD
        log_proc = _run(["git", "log", "--oneline", f"{base_sha}..{head_sha}"], cwd=upstream, check=False)
        commits = [ln for ln in log_proc.stdout.splitlines() if ln.strip()]

        merged_files: list[str] = []
        conflicted_files: list[str] = []
        skipped_files: list[str] = []

        with tempfile.TemporaryDirectory(prefix="hoffle-merge-") as work:
            work_dir = Path(work)
            for fname in tracked:
                up_path = _find_upstream_path(upstream, head_sha, fname)
                if not up_path:
                    skipped_files.append(fname)
                    continue
                theirs_raw = _git_show(upstream, head_sha, up_path)
                base_raw = _git_show(upstream, base_sha, up_path)
                if theirs_raw is None:
                    skipped_files.append(fname)
                    continue
                local_file = ENGINE_DIR / fname
                if base_raw == theirs_raw and local_file.exists():
                    continue  # Unchanged upstream

                flat = "/" in fname
                theirs_tx = theirs_raw if flat else rewrite_imports(theirs_raw, module_names)
                base_tx = theirs_tx if base_raw is None else base_raw if flat else rewrite_imports(base_raw, module_names)

                # Privacy / secret check before touching working tree
                leak = SECRET_RE.search(theirs_tx.encode("utf-8"))
                if leak:
                    raise RuntimeError(
                        f"Sync aborted: potential secret detected in upstream {fname} "
                        f"({leak.group(0)[:16].decode(errors='replace')}...)"
                    )

                if args.check:
                    merged_files.append(fname)
                    continue

                if not local_file.exists():
                    local_file.parent.mkdir(parents=True, exist_ok=True)
                    local_file.write_text(theirs_tx, encoding="utf-8")
                    merged_files.append(fname)
                    continue

                tmp_name = fname.replace("/", "_")
                ours_tmp = work_dir / f"{tmp_name}.ours"
                base_tmp = work_dir / f"{tmp_name}.base"
                theirs_tmp = work_dir / f"{tmp_name}.theirs"
                ours_tmp.write_text(local_file.read_text(encoding="utf-8"), encoding="utf-8")
                base_tmp.write_text(base_tx, encoding="utf-8")
                theirs_tmp.write_text(theirs_tx, encoding="utf-8")

                mproc = _run(
                    [
                        "git", "merge-file",
                        "-L", "studio",
                        "-L", f"upstream-base ({base_sha[:8]})",
                        "-L", f"upstream-head ({head_sha[:8]})",
                        str(ours_tmp), str(base_tmp), str(theirs_tmp),
                    ],
                    check=False,
                )
                merged_text = ours_tmp.read_text(encoding="utf-8")
                local_file.write_text(merged_text, encoding="utf-8")
                if mproc.returncode == 0:
                    merged_files.append(fname)
                else:
                    conflicted_files.append(fname)

        print(f"Upstream range : {base_sha[:10]} -> {head_sha[:10]} ({len(commits)} commits)")
        print(f"Cleanly merged : {', '.join(merged_files) if merged_files else 'none'}")
        if conflicted_files:
            print(f"Conflicts      : {', '.join(conflicted_files)}", file=sys.stderr)

        if not args.check and not args.no_update_state and not conflicted_files:
            state["last_synced_sha"] = head_sha
            state["last_synced_at"] = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
            STATE_FILE.write_text(json.dumps(state, indent=2) + "\n", encoding="utf-8")

        if args.write_pr_body:
            lines = [
                "## Automated Upstream Engine Sync",
                "",
                f"Synced DJ rules & DSP engine updates from `{repo_slug}` (`{base_sha[:10]}` -> `{head_sha[:10]}`).",
                "",
                "### Updated Engine Modules",
            ]
            if merged_files:
                lines += [f"- `backend/engine/{f}` (merged cleanly)" for f in merged_files]
            if conflicted_files:
                lines += [f"- `backend/engine/{f}` (**has merge conflicts — manual review needed**)" for f in conflicted_files]
            if not merged_files and not conflicted_files:
                lines.append("- No tracked engine files changed (pointer advanced).")
            if commits:
                lines += ["", "### Upstream Commits"] + [f"- `{c}`" for c in commits[:30]]
            args.write_pr_body.write_text("\n".join(lines) + "\n", encoding="utf-8")

        return 1 if conflicted_files else 0
    finally:
        if tmp_root:
            shutil.rmtree(tmp_root, ignore_errors=True)


if __name__ == "__main__":
    raise SystemExit(main())
