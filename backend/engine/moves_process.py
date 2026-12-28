"""Runs a script of dj_moves/ (live.py, change.py) as a process of its own: python -m backend.engine.moves_process <script> <its arguments>.

Those scripts come from the music bot, where every module lies side by side ("import stems") and every song is a video ("yt:<id>").
Here they find the studio's own engine under those names, and a local file under its fingerprint. So they stay as they are upstream."""
import importlib
import os
import runpy
import sys

ENGINE = os.path.dirname(os.path.abspath(__file__))
MODULES = ("beatgrid", "dj", "djbrain", "keylock", "loops", "lufs", "melody", "mixer", "mixes", "realdj", "stations", "stem_mixes", "stems", "words")


def all_keys(keys):
    """Every key a song may be filed under, for one the scripts call "yt:<id>"."""
    out = []
    for key in keys or ():
        out.append(key)
        if isinstance(key, str) and key.startswith("yt:"):
            out += ["sha:" + key[3:], "brain:" + key[3:]]
    return out


def prepare():
    """The studio's engine under the names the scripts import."""
    os.environ["DJ_BOT"] = ENGINE
    found = {name: importlib.import_module("backend.engine." + name) for name in MODULES}
    sys.modules.update(found)
    lookup, get = found["stems"].lookup, found["mixer"].cache.get
    found["stems"].lookup = lambda keys: lookup(all_keys(keys))
    found["mixer"].cache.get = lambda *keys: get(*all_keys(keys))


def main():
    script = os.path.join(ENGINE, "dj_moves", os.path.basename(sys.argv[1]))
    prepare()
    sys.path.insert(0, os.path.dirname(script))       # they import each other flat, too
    sys.argv = [script, *sys.argv[2:]]
    runpy.run_path(script, run_name="__main__")


if __name__ == "__main__":
    main()
