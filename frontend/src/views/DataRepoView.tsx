import React, { useEffect, useState } from 'react';
import {
  Database,
  Download,
  FolderGit2,
  GitBranch,
  KeyRound,
  RefreshCw,
  Save,
  Settings,
  ShieldCheck,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { api } from '../api/client';
import { at } from '../lib/where';
import type { DataRepoEntry, SystemCapabilities } from '../api/types';

interface DataRepoViewProps {
  onNotice: (msg: string) => void;
}

export const DataRepoView: React.FC<DataRepoViewProps> = ({ onNotice }) => {
  const [repos, setRepos] = useState<DataRepoEntry[]>([]);
  const [localStats, setLocalStats] = useState<Record<string, number | boolean>>({});
  const [dataDir, setDataDir] = useState('');
  const [settings, setSettings] = useState<Record<string, unknown>>({});
  const [caps, setCaps] = useState<SystemCapabilities | null>(null);
  const [recordings, setRecordings] = useState<
    Array<{ filename: string; path: string; format: string; size_bytes: number; created_at: number }>
  >([]);

  // Connect Repo form
  const [repoSource, setRepoSource] = useState('');
  const [repoName, setRepoName] = useState('');
  const [busy, setBusy] = useState(false);

  // Export Repo form
  const [exportPath, setExportPath] = useState('');
  const [exportRemote, setExportRemote] = useState('');
  const [exportMsg, setExportMsg] = useState('Update Hoffle AI DJ Studio brain & mixes');
  const [exportPush, setExportPush] = useState(false);
  const [exportInit, setExportInit] = useState(true);

  const refresh = async () => {
    try {
      const [dr, st, cp, rec] = await Promise.all([
        api.getDataRepos(),
        api.getSettings(),
        api.getCapabilities(),
        api.getRecordings(),
      ]);
      setRepos(dr.repos || []);
      setLocalStats(dr.local || {});
      setDataDir(dr.data_dir || '');
      setSettings(st || {});
      setCaps(cp);
      setRecordings(rec.files || []);
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Failed to load settings');
    }
  };

  useEffect(() => {
    refresh();
  }, []);

  const connectRepo = async () => {
    if (!repoSource.trim()) return;
    setBusy(true);
    try {
      await api.connectDataRepo({ source: repoSource.trim(), name: repoName.trim() || undefined, import_now: true });
      setRepoSource('');
      setRepoName('');
      onNotice('Connected and imported ai-dj-data repository!');
      await refresh();
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Could not connect repository');
    } finally {
      setBusy(false);
    }
  };

  const syncRepo = async (id: string) => {
    setBusy(true);
    try {
      await api.syncDataRepo(id, true, false);
      onNotice('Synced & merged DJ Brain data from repository!');
      await refresh();
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Sync failed');
    } finally {
      setBusy(false);
    }
  };

  const syncAllRepos = async () => {
    setBusy(true);
    try {
      await api.syncAllDataRepos();
      onNotice('Synced all auto-sync ai-dj-data repositories!');
      await refresh();
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Sync failed');
    } finally {
      setBusy(false);
    }
  };

  const toggleAutoSync = async (id: string, nextVal: boolean) => {
    try {
      await api.setDataRepoAutoSync(id, nextVal);
      setRepos((prev) => prev.map((r) => (r.id === id ? { ...r, auto_sync: nextVal } : r)));
      onNotice(nextVal ? 'Enabled auto-sync on startup for this repo.' : 'Disabled auto-sync on startup.');
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Could not update auto-sync');
    }
  };

  const exportRepo = async () => {
    if (!exportPath.trim()) {
      onNotice('Specify a local export repository folder path first.');
      return;
    }
    setBusy(true);
    try {
      const res = (await api.exportDataRepo({
        target_path: exportPath.trim(),
        commit_message: exportMsg.trim() || 'Update Hoffle AI DJ data',
        push: exportPush,
        init_git: exportInit,
        remote_url: exportRemote.trim(),
      })) as { written: number; committed: boolean; pushed: boolean };
      onNotice(
        `Exported ${res.written} files safely (0 secrets, 0 audio files)${res.committed ? ' · Committed' : ''}${
          res.pushed ? ' · Pushed!' : ''
        }`,
      );
      await refresh();
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Export failed');
    } finally {
      setBusy(false);
    }
  };

  const saveSettings = async () => {
    try {
      const updated = await api.saveSettings(settings);
      setSettings(updated);
      onNotice('Settings saved!');
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Save failed');
    }
  };

  const statBadges = [
    { label: 'Brain Songs', val: localStats.brain_songs ?? 0 },
    { label: 'Structure Maps', val: localStats.structures ?? 0 },
    { label: 'AI DJ Plans', val: localStats.plans ?? 0 },
    { label: 'Mood Stations', val: localStats.stations ?? 0 },
    { label: 'Custom Mixes', val: localStats.mixes ?? 0 },
    { label: 'Word Timings', val: localStats.words ?? 0 },
    { label: 'LUFS Records', val: localStats.lufs ?? 0 },
  ];

  return (
    <div className="flex flex-col gap-4 max-w-[1620px] mx-auto w-full">
      {/* Local AI DJ Brain Summary */}
      <div className="studio-panel rounded-2xl p-4 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-black text-white flex items-center gap-2">
              <Database className="w-4 h-4 text-purple-400" />
              Local AI DJ Brain &amp; Shareable Data Repositories (ai-dj-data)
            </h2>
            <p className="text-xs text-slate-400">
              Connect any <code className="text-amber-300">hoffle-ai-dj-data</code> compatible GitHub repo or folder to
              share pre-analyzed beat grids, CLAP similarity brains, mood stations, word timings, and pair mixes — or
              export & push your own!
            </p>
          </div>
          <span className="text-[11px] font-mono text-slate-400 bg-black/40 px-2.5 py-1 rounded-lg border border-white/5">
            Data Dir: {dataDir}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
          {statBadges.map((s) => (
            <div key={s.label} className="rounded-xl bg-[#090c12] border border-white/10 p-2.5 text-center">
              <div className="text-lg font-black font-mono text-white">{String(s.val)}</div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">{s.label}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Connect / Import & Export / Push Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Connect & Import Data Repo */}
        <div className="studio-panel rounded-2xl p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-black tracking-widest uppercase text-cyan-300 flex items-center gap-2">
              <FolderGit2 className="w-4 h-4" /> Connect & Import a Data Repo
            </h3>
            {repos.length > 0 && (
              <button
                onClick={syncAllRepos}
                disabled={busy}
                className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-200 text-[11px] font-bold disabled:opacity-40"
              >
                <RefreshCw className="w-3 h-3" /> Sync All
              </button>
            )}
          </div>
          <div className="flex flex-col gap-2">
            <input
              type="text"
              value={repoSource}
              onChange={(e) => setRepoSource(e.target.value)}
              placeholder="Git URL (https://github.com/user/my-ai-dj-data.git) or local folder path..."
              className="bg-[#080a0f] border border-white/10 rounded-xl px-3 py-2 text-xs text-white placeholder:text-slate-500"
            />
            <div className="flex gap-2">
              <input
                type="text"
                value={repoName}
                onChange={(e) => setRepoName(e.target.value)}
                placeholder="Optional nickname (e.g. My Club Brain)"
                className="flex-1 bg-[#080a0f] border border-white/10 rounded-xl px-3 py-2 text-xs text-white placeholder:text-slate-500"
              />
              <button
                onClick={connectRepo}
                disabled={busy}
                className="px-4 py-2 rounded-xl bg-cyan-500 text-slate-950 font-black text-xs hover:brightness-110 disabled:opacity-40"
              >
                {busy ? 'Syncing…' : 'Connect & Import'}
              </button>
            </div>
          </div>

          <div className="flex flex-col gap-2 mt-1">
            {repos.length === 0 ? (
              <div className="text-xs text-slate-500 py-4 text-center border border-dashed border-white/10 rounded-xl">
                No external data repositories connected yet.
              </div>
            ) : (
              repos.map((r) => (
                <div
                  key={r.id}
                  className="rounded-xl bg-[#090c12] border border-white/10 p-3 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-white flex items-center gap-1.5">
                      <GitBranch className="w-3.5 h-3.5 text-cyan-400" />
                      {r.name}
                    </div>
                    <div className="text-[11px] font-mono text-slate-400 truncate">{r.url || r.path}</div>
                    <div className="text-[10px] text-slate-500 mt-0.5 flex flex-wrap items-center gap-2">
                      <span>
                        {String(r.stats?.brain_songs ?? 0)} songs · {String(r.stats?.mixes ?? 0)} mixes ·{' '}
                        {String(r.stats?.words ?? 0)} word timings
                      </span>
                      <label className="inline-flex items-center gap-1 text-slate-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(r.auto_sync)}
                          onChange={(e) => toggleAutoSync(r.id, e.target.checked)}
                        />
                        Auto-sync on startup
                      </label>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      onClick={() => syncRepo(r.id)}
                      disabled={busy}
                      className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-200 text-xs font-bold"
                    >
                      <RefreshCw className="w-3 h-3" /> Sync
                    </button>
                    <button
                      onClick={async () => {
                        await api.removeDataRepo(r.id);
                        refresh();
                      }}
                      className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400"
                      title="Disconnect repository"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Export & Push Your Own Data Repo */}
        <div className="studio-panel rounded-2xl p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-black tracking-widest uppercase text-amber-300 flex items-center gap-2">
              <UploadCloud className="w-4 h-4" /> Save &amp; Push Your Own ai-dj-data Repo
            </h3>
            <span className="flex items-center gap-1 text-[10px] text-emerald-300 font-bold">
              <ShieldCheck className="w-3.5 h-3.5" /> Secret & Audio Guard Active
            </span>
          </div>
          <p className="text-[11px] text-slate-400">
            Exports your analyzed BPM/Camelot grids, DJ Brain, custom pair mixes, LUFS, and word timings — automatically
            blocking MP3/FLAC/WAV audio binaries, API keys, and files over 95 MB.
          </p>
          <input
            type="text"
            value={exportPath}
            onChange={(e) => setExportPath(e.target.value)}
            placeholder="Local folder for your data repo (e.g. ~/my-hoffle-ai-dj-data)"
            className="bg-[#080a0f] border border-white/10 rounded-xl px-3 py-2 text-xs text-white placeholder:text-slate-500"
          />
          <input
            type="text"
            value={exportRemote}
            onChange={(e) => setExportRemote(e.target.value)}
            placeholder="Optional Git remote URL if initializing new repo (git@github.com:you/my-dj-data.git)"
            className="bg-[#080a0f] border border-white/10 rounded-xl px-3 py-2 text-xs text-white placeholder:text-slate-500"
          />
          <input
            type="text"
            value={exportMsg}
            onChange={(e) => setExportMsg(e.target.value)}
            placeholder="Git commit message"
            className="bg-[#080a0f] border border-white/10 rounded-xl px-3 py-2 text-xs text-white placeholder:text-slate-500"
          />
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300">
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" checked={exportInit} onChange={(e) => setExportInit(e.target.checked)} />
              Init Git repo if new
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" checked={exportPush} onChange={(e) => setExportPush(e.target.checked)} />
              Auto <code className="text-[var(--violet)]">git push</code> after commit
            </label>
            <button
              onClick={exportRepo}
              disabled={busy}
              className="px-4 py-2 rounded-xl bg-amber-500 text-slate-950 font-black text-xs hover:brightness-110 disabled:opacity-40"
            >
              Export & Save Data Repo
            </button>
          </div>
        </div>
      </div>

      {/* Studio Settings & User Lyrics / Whisper / Audio Configuration */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="studio-panel rounded-2xl p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-black tracking-widest uppercase text-slate-200 flex items-center gap-2">
              <Settings className="w-4 h-4 text-amber-400" /> Audio, Stems & Whisper Settings
            </h3>
            <button
              onClick={saveSettings}
              className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-500 text-slate-950 font-black text-xs hover:brightness-110"
            >
              <Save className="w-3.5 h-3.5" /> Save Settings
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <label className="flex flex-col gap-1">
              <span className="text-slate-400 font-semibold">Audio Output Mode</span>
              <select
                value={String(settings.audio_output || 'web')}
                onChange={(e) => setSettings((s) => ({ ...s, audio_output: e.target.value }))}
                className="bg-[#080a0f] border border-white/10 rounded-xl px-2.5 py-2 text-white"
              >
                <option value="web">WebAudio Stream (Recommended — macOS, Linux & Windows)</option>
                <option value="native">Native PortAudio Device</option>
                <option value="both">Both (WebAudio + Native)</option>
              </select>
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-slate-400 font-semibold">Whisper Local Model</span>
              <select
                value={String(settings.whisper_model || 'small')}
                onChange={(e) => setSettings((s) => ({ ...s, whisper_model: e.target.value }))}
                className="bg-[#080a0f] border border-white/10 rounded-xl px-2.5 py-2 text-white"
              >
                <option value="tiny">tiny (fastest, ~75 MB)</option>
                <option value="base">base (~145 MB)</option>
                <option value="small">small (balanced, ~460 MB)</option>
                <option value="medium">medium (~1.5 GB)</option>
                <option value="large-v3-turbo">large-v3-turbo (best accuracy)</option>
              </select>
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-slate-400 font-semibold">Demucs Stems Model</span>
              <select
                value={String(settings.stems_model || 'htdemucs')}
                onChange={(e) => setSettings((s) => ({ ...s, stems_model: e.target.value }))}
                className="bg-[#080a0f] border border-white/10 rounded-xl px-2.5 py-2 text-white"
              >
                <option value="htdemucs">htdemucs (Fast — great for on-the-go)</option>
                <option value="htdemucs_ft">htdemucs_ft (Studio Quality — slower)</option>
              </select>
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-slate-400 font-semibold">Live Set Recording Format</span>
              <select
                value={String(settings.recording_format || 'flac')}
                onChange={(e) => setSettings((s) => ({ ...s, recording_format: e.target.value }))}
                className="bg-[#080a0f] border border-white/10 rounded-xl px-2.5 py-2 text-white"
              >
                <option value="flac">FLAC (Lossless)</option>
                <option value="wav">WAV (Uncompressed PCM)</option>
                <option value="mp3">MP3 (320 kbps)</option>
              </select>
            </label>
          </div>

          {/* Optional User Lyrics API Keys */}
          <div className="pt-2 border-t border-white/5 flex flex-col gap-2 text-xs">
            <div className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-widest text-slate-400">
              <KeyRound className="w-3.5 h-3.5 text-pink-400" />
              Lyrics Sources (LRCLIB is free & enabled by default; optional BYO API keys)
            </div>
            <div className="flex flex-wrap gap-4">
              <label className="flex items-center gap-1.5 cursor-pointer text-slate-200">
                <input
                  type="checkbox"
                  checked={Boolean(settings.lyrics_lrclib ?? true)}
                  onChange={(e) => setSettings((s) => ({ ...s, lyrics_lrclib: e.target.checked }))}
                />
                LRCLIB (Free Open-Source Synced Lyrics)
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer text-slate-200">
                <input
                  type="checkbox"
                  checked={Boolean(settings.lyrics_whisper_enabled ?? true)}
                  onChange={(e) => setSettings((s) => ({ ...s, lyrics_whisper_enabled: e.target.checked }))}
                />
                Local Whisper Fallback
              </label>
            </div>
            <input
              type="password"
              value={String(settings.musixmatch_api_key || '')}
              onChange={(e) => setSettings((s) => ({ ...s, musixmatch_api_key: e.target.value }))}
              placeholder="Optional: Your own Musixmatch RapidAPI Key (stored locally only)"
              className="bg-[#080a0f] border border-white/10 rounded-xl px-3 py-2 text-xs text-white placeholder:text-slate-500"
            />
            <input
              type="text"
              value={String(settings.custom_lyrics_url || '')}
              onChange={(e) => setSettings((s) => ({ ...s, custom_lyrics_url: e.target.value }))}
              placeholder="Optional: Custom lyrics scraper URL (receives ?artist=...&title=...)"
              className="bg-[#080a0f] border border-white/10 rounded-xl px-3 py-2 text-xs text-white placeholder:text-slate-500"
            />
          </div>
        </div>

        {/* Recorded Live DJ Sets */}
        <div className="studio-panel rounded-2xl p-4 flex flex-col gap-3">
          <h3 className="text-xs font-black tracking-widest uppercase text-slate-200 flex items-center gap-2">
            <Download className="w-4 h-4 text-emerald-400" />
            Recorded Live DJ Sets ({recordings.length})
          </h3>
          {recordings.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500 border border-dashed border-white/10 rounded-xl">
              Press the red <strong>REC</strong> button in the top bar while mixing to record your live AI DJ sets to
              FLAC, WAV, or MP3.
            </div>
          ) : (
            <div className="flex flex-col gap-1.5 max-h-[300px] overflow-y-auto">
              {recordings.map((rec) => (
                <div
                  key={rec.filename}
                  className="rounded-xl bg-[#090c12] border border-white/10 px-3 py-2 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-white truncate">{rec.filename}</div>
                    <div className="text-[10px] font-mono text-slate-400">
                      {rec.format.toUpperCase()} · {(rec.size_bytes / (1024 * 1024)).toFixed(1)} MB
                    </div>
                  </div>
                  <a
                    href={at(`/api/recordings/download/${encodeURIComponent(rec.filename)}`)}
                    download={rec.filename}
                    className="px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 font-bold text-[11px] shrink-0"
                  >
                    Download
                  </a>
                </div>
              ))}
            </div>
          )}
          {caps?.native_devices && caps.native_devices.length > 0 && (
            <div className="text-[11px] text-slate-400 pt-2 border-t border-white/5">
              Native audio devices detected: {caps.native_devices.map((d) => d.name).join(', ')}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
