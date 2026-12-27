import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Cpu,
  Download,
  Loader2,
  Pause,
  Play,
  Sparkles,
  Square,
  Terminal,
  Trash2,
  Wrench,
  XCircle,
} from 'lucide-react';
import { api } from '../api/client';
import type { PrepJob, SystemCapabilities } from '../api/types';

interface PrepLabViewProps {
  onNotice: (msg: string) => void;
}

export const PrepLabView: React.FC<PrepLabViewProps> = ({ onNotice }) => {
  const [caps, setCaps] = useState<SystemCapabilities | null>(null);
  const [prep, setPrep] = useState<{
    paused: boolean;
    running: PrepJob | null;
    counts: { queued: number; done: number; failed: number; total: number };
    jobs: PrepJob[];
    logs: Array<{ at: number; level: string; msg: string }>;
  } | null>(null);
  const [stages, setStages] = useState<Record<string, boolean>>({
    analyze: true,
    stems: false,
    lyrics: true,
    brain: true,
  });

  const refresh = async () => {
    try {
      const [c, p] = await Promise.all([api.getCapabilities(), api.getPrepStatus()]);
      setCaps(c);
      setPrep(p as typeof prep);
    } catch {
      // ignore poll blip
    }
  };

  useEffect(() => {
    refresh();
    const id = setInterval(refresh, 2000);
    return () => clearInterval(id);
  }, []);

  const runBatchAll = async () => {
    const activeStages = Object.entries(stages)
      .filter(([, on]) => on)
      .map(([k]) => k);
    if (!activeStages.length) {
      onNotice('Select at least one preparation stage.');
      return;
    }
    try {
      const res = (await api.prepAll(activeStages)) as { enqueued: number };
      onNotice(`Queued ${res.enqueued} tracks for: ${activeStages.join(', ')}`);
      refresh();
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Could not start batch prep');
    }
  };

  const installExtra = async (name: string) => {
    try {
      await api.installExtra(name);
      onNotice(`Installing ${name} in background — watch progress below!`);
      refresh();
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Install failed');
    }
  };

  return (
    <div className="flex flex-col gap-4 max-w-[1620px] mx-auto w-full">
      {/* Batch Preparation Controls */}
      <div className="studio-panel rounded-2xl p-4 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-black text-white flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-400" />
              Prep Lab — Pre-Analyze Library or Prepare On-The-Go
            </h2>
            <p className="text-xs text-slate-400">
              Prepare songs ahead of time for instant club-grade stems, kick-locked beat grids, word-synced Whisper
              lyrics, and AI Brain mood profiles — all running 100% locally on your hardware.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={runBatchAll}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-rose-500 text-slate-950 font-black text-xs hover:brightness-110 transition"
            >
              <Play className="w-3.5 h-3.5 fill-current" /> Prep Entire Library
            </button>
            <button
              onClick={async () => {
                await api.pausePrep(!prep?.paused);
                refresh();
              }}
              className="px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-slate-200 flex items-center gap-1"
            >
              {prep?.paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
              {prep?.paused ? 'Resume' : 'Pause'}
            </button>
            <button
              onClick={async () => {
                await api.cancelPrep();
                refresh();
              }}
              className="px-3 py-2 rounded-xl bg-white/5 hover:bg-rose-500/20 border border-white/10 text-xs font-bold text-slate-300 hover:text-rose-300 flex items-center gap-1"
            >
              <Square className="w-3 h-3" /> Stop Queue
            </button>
          </div>
        </div>

        {/* Stage Toggles */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
          {[
            {
              id: 'analyze',
              title: '1. Fast Audio DSP',
              desc: 'BPM, Albrecht-Shanahan Camelot key, energy, 3-band RGB waveform, EBU R128 LUFS',
              ready: true,
            },
            {
              id: 'stems',
              title: '2. Demucs AI Stems',
              desc: 'Drums / Bass / Vocals / Music lossless FLAC stems + kick-grid refinement + melody',
              ready: Boolean(caps?.extras.stems?.installed),
            },
            {
              id: 'lyrics',
              title: '3. Lyrics & Whisper',
              desc: 'LRCLIB free synced lyrics + local Whisper transcription + MMS word timing',
              ready: true,
            },
            {
              id: 'brain',
              title: '4. AI Brain & Moods',
              desc: 'Mood stations, sound similarity (CLAP if installed) & structure metadata',
              ready: true,
            },
          ].map((st) => (
            <label
              key={st.id}
              className={`cursor-pointer rounded-xl p-3 border transition flex flex-col gap-1 ${
                stages[st.id]
                  ? 'bg-amber-500/10 border-amber-400/40'
                  : 'bg-[#090c12] border-white/10 hover:border-white/20'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold text-white">{st.title}</span>
                <input
                  type="checkbox"
                  checked={stages[st.id]}
                  onChange={(e) => setStages((s) => ({ ...s, [st.id]: e.target.checked }))}
                  className="accent-amber-400"
                />
              </div>
              <span className="text-[11px] text-slate-400 leading-snug">{st.desc}</span>
              {!st.ready && (
                <span className="text-[10px] text-amber-300 font-semibold mt-1">
                  Requires optional install below
                </span>
              )}
            </label>
          ))}
        </div>
      </div>

      {/* Hardware & Open-Source Engine Capabilities + 1-Click Optional AI Installers */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="studio-panel rounded-2xl p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-black tracking-widest uppercase text-slate-200 flex items-center gap-2">
              <Cpu className="w-4 h-4 text-cyan-400" />
              Local Hardware & Open-Source Stack
            </h3>
            {caps && (
              <span className="text-[11px] font-mono text-cyan-300 bg-cyan-500/10 px-2 py-0.5 rounded-lg border border-cyan-500/20">
                {caps.gpu.name} · {caps.cpu_cores} cores
              </span>
            )}
          </div>

          {/* Core System Tools */}
          {caps && (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {Object.entries(caps.tools).map(([name, info]) => (
                <div
                  key={name}
                  className="rounded-xl bg-[#090c12] border border-white/10 px-3 py-2 flex items-center justify-between"
                >
                  <div>
                    <div className="text-xs font-bold text-white uppercase">{name}</div>
                    {!info.installed && info.hint && (
                      <div className="text-[10px] font-mono text-amber-300">{info.hint}</div>
                    )}
                  </div>
                  {info.installed ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  ) : (
                    <XCircle className="w-4 h-4 text-rose-400 shrink-0" />
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Optional AI Model Packages */}
          <div className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-widest text-slate-400 pt-1">
            <Wrench className="w-3.5 h-3.5 text-purple-400" />
            Optional Local AI Modules (1-Click Install)
          </div>
          <div className="flex flex-col gap-2">
            {caps &&
              Object.entries(caps.extras).map(([key, extra]) => {
                const job = caps.install_jobs?.[key];
                const installing = job?.status === 'running';
                return (
                  <div
                    key={key}
                    className="rounded-xl bg-[#090c12] border border-white/10 p-3 flex flex-col gap-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-bold text-white flex items-center gap-2">
                          {extra.label}
                          <span className="text-[10px] font-mono text-slate-500">{extra.size_hint}</span>
                        </div>
                        <div className="text-[11px] text-slate-400">{extra.description}</div>
                      </div>
                      {extra.installed ? (
                        <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-[10px] font-black shrink-0">
                          INSTALLED
                        </span>
                      ) : (
                        <button
                          onClick={() => installExtra(key)}
                          disabled={installing}
                          className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-purple-500/20 hover:bg-purple-500/35 border border-purple-400/40 text-purple-200 text-xs font-bold shrink-0 disabled:opacity-50"
                        >
                          {installing ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Download className="w-3.5 h-3.5" />
                          )}
                          {installing ? 'Installing…' : 'Install'}
                        </button>
                      )}
                    </div>
                    {job && job.log && job.log.length > 0 && (
                      <pre className="text-[10px] font-mono text-slate-400 bg-black/50 rounded-lg p-2 max-h-24 overflow-y-auto whitespace-pre-wrap">
                        {job.log.slice(-6).join('\n')}
                      </pre>
                    )}
                  </div>
                );
              })}
          </div>
        </div>

        {/* Live Prep Queue & Activity Log */}
        <div className="studio-panel rounded-2xl p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-black tracking-widest uppercase text-slate-200 flex items-center gap-2">
              <Terminal className="w-4 h-4 text-amber-400" />
              Preparation Queue ({prep?.counts.queued ?? 0} queued · {prep?.counts.done ?? 0} done)
            </h3>
            <button
              onClick={async () => {
                await api.clearPrep();
                refresh();
              }}
              className="text-[11px] text-slate-400 hover:text-white flex items-center gap-1"
            >
              <Trash2 className="w-3 h-3" /> Clear Done
            </button>
          </div>

          <div className="flex flex-col gap-1.5 max-h-[260px] overflow-y-auto">
            {!prep?.jobs?.length ? (
              <div className="py-10 text-center text-xs text-slate-500 border border-dashed border-white/10 rounded-xl">
                No preparation jobs running. Drop songs into the Booth for instant on-the-go prep, or click{' '}
                <strong>Prep Entire Library</strong> above.
              </div>
            ) : (
              prep.jobs.map((j) => (
                <div
                  key={j.id}
                  className="rounded-xl bg-[#090c12] border border-white/10 px-3 py-2 flex flex-col gap-1"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-white truncate">{j.title}</span>
                    <span
                      className={`text-[10px] font-black uppercase px-1.5 py-0.5 rounded ${
                        j.status === 'done'
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : j.status === 'running'
                            ? 'bg-amber-500/20 text-amber-300'
                            : j.status === 'failed'
                              ? 'bg-rose-500/20 text-rose-300'
                              : 'bg-white/10 text-slate-400'
                      }`}
                    >
                      {j.status === 'running' ? j.current_stage || 'running' : j.status}
                    </span>
                  </div>
                  <div className="h-1 rounded-full bg-white/10 overflow-hidden">
                    <div
                      className={`h-full transition-[width] ${
                        j.status === 'failed' ? 'bg-rose-500' : 'bg-gradient-to-r from-amber-400 to-emerald-400'
                      }`}
                      style={{ width: `${Math.round(j.progress * 100)}%` }}
                    />
                  </div>
                  {j.error && <div className="text-[10px] text-rose-300">{j.error}</div>}
                </div>
              ))
            )}
          </div>

          <div className="text-[10px] font-extrabold uppercase tracking-widest text-slate-400 pt-1">
            Recent Logs
          </div>
          <div className="rounded-xl bg-black/50 border border-white/5 p-2.5 font-mono text-[11px] text-slate-400 max-h-[170px] overflow-y-auto space-y-0.5">
            {prep?.logs?.length ? (
              prep.logs
                .slice()
                .reverse()
                .map((l, i) => (
                  <div key={i} className={l.level === 'warning' ? 'text-amber-300' : 'text-slate-400'}>
                    {l.msg}
                  </div>
                ))
            ) : (
              <div className="text-slate-600">Waiting for activity…</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
