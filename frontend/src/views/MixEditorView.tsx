import React, { useEffect, useRef, useState } from 'react';
import { Headphones, Play, RotateCcw, Save, Sliders, Trash2 } from 'lucide-react';
import { api } from '../api/client';
import type { BoothState, MixSpec } from '../api/types';

interface MixEditorViewProps {
  state: BoothState | null;
  onCmd: (body: Record<string, unknown>) => void;
  onNotice: (msg: string) => void;
}

const LANE_DEFS: Array<{ id: string; label: string; color: string; min: number; max: number }> = [
  { id: 'out.vol', label: 'OUT Volume', color: '#ff8a1c', min: 0, max: 1 },
  { id: 'in.vol', label: 'IN Volume', color: '#22d3ee', min: 0, max: 1 },
  { id: 'out.low', label: 'OUT Bass EQ', color: '#3b82f6', min: 0, max: 1 },
  { id: 'in.low', label: 'IN Bass EQ', color: '#60a5fa', min: 0, max: 1 },
  { id: 'out.filter', label: 'OUT Filter', color: '#a855f7', min: -1, max: 1 },
  { id: 'in.filter', label: 'IN Filter', color: '#c084fc', min: -1, max: 1 },
  { id: 'out.vocals', label: 'OUT Vocals Stem', color: '#ec4899', min: 0, max: 1 },
  { id: 'in.vocals', label: 'IN Vocals Stem', color: '#f472b6', min: 0, max: 1 },
  { id: 'out.drums', label: 'OUT Drums Stem', color: '#f59e0b', min: 0, max: 1 },
  { id: 'in.drums', label: 'IN Drums Stem', color: '#fbbf24', min: 0, max: 1 },
  { id: 'out.echo', label: 'OUT Echo FX', color: '#2fe07a', min: 0, max: 1 },
];

function defaultMix(beats = 32): MixSpec {
  const half = beats / 2;
  return {
    beats,
    out_at: null,
    in_at: null,
    in_start: 0,
    lanes: {
      'out.vol': [
        [0, 1],
        [half, 1],
        [beats, 0],
      ],
      'in.vol': [
        [0, 0],
        [half, 1],
        [beats, 1],
      ],
      'out.low': [
        [0, 1],
        [half - 1, 1],
        [half, 0],
      ],
      'in.low': [
        [0, 0],
        [half - 1, 0],
        [half, 1],
      ],
    },
  };
}

export const MixEditorView: React.FC<MixEditorViewProps> = ({ state, onCmd, onNotice }) => {
  const [outDeck, setOutDeck] = useState<'A' | 'B'>('A');
  const inDeck = outDeck === 'A' ? 'B' : 'A';
  const [spec, setSpec] = useState<MixSpec>(() => defaultMix(32));
  const [activeLane, setActiveLane] = useState<string>('out.vol');
  const [previewing, setPreviewing] = useState(false);
  const [savedMixes, setSavedMixes] = useState<
    Array<{ pair: string; out: string; in: string; mix: MixSpec; at: number }>
  >([]);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const loadSaved = async () => {
    try {
      const res = await api.getSavedMixes();
      setSavedMixes(res.mixes || []);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadSaved();
  }, []);

  useEffect(() => {
    if (state?.mix?.saved) {
      setSpec(state.mix.saved);
      setOutDeck(state.mix.out);
    }
  }, [state?.mix?.out, state?.mix?.in]);

  const deckOut = state?.decks[outDeck];
  const deckIn = state?.decks[inDeck];
  const canEdit = Boolean(deckOut?.loaded && deckIn?.loaded);

  const laneDef = LANE_DEFS.find((l) => l.id === activeLane) || LANE_DEFS[0];
  const points = spec.lanes[activeLane] || [
    [0, laneDef.min < 0 ? 0 : 1],
    [spec.beats, laneDef.min < 0 ? 0 : 1],
  ];

  const handleSvgClick = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const xFrac = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const yFrac = 1 - Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    const beat = Math.round(xFrac * spec.beats * 2) / 2; // snap to half-beat
    const val = Number((laneDef.min + yFrac * (laneDef.max - laneDef.min)).toFixed(2));

    setSpec((prev) => {
      const existing = [...(prev.lanes[activeLane] || [])];
      const filtered = existing.filter((p) => Math.abs(p[0] - beat) > 0.35);
      filtered.push([beat, val]);
      filtered.sort((a, b) => a[0] - b[0]);
      return { ...prev, lanes: { ...prev.lanes, [activeLane]: filtered } };
    });
  };

  const preview = async () => {
    if (!canEdit) return;
    setPreviewing(true);
    try {
      const blob = await api.previewMix(outDeck, inDeck, spec);
      const url = URL.createObjectURL(blob);
      if (audioRef.current) {
        audioRef.current.src = url;
        await audioRef.current.play();
      }
      onNotice('Playing rendered mix preview');
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Preview failed');
    } finally {
      setPreviewing(false);
    }
  };

  const saveMix = async () => {
    try {
      await onCmd({ op: 'mix_save', out: outDeck, in: inDeck, mix: spec });
      onNotice('Saved custom transition curve for this song pair!');
      loadSaved();
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Could not save mix');
    }
  };

  const playNow = async () => {
    try {
      await onCmd({ op: 'mix_now', out: outDeck, in: inDeck, mix: spec });
      onNotice('Triggered custom transition on the next bar!');
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Could not start mix');
    }
  };

  return (
    <div className="flex flex-col gap-4 max-w-[1620px] mx-auto w-full">
      <div className="studio-panel rounded-2xl p-4 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-black text-white flex items-center gap-2">
              <Sliders className="w-4 h-4 text-amber-400" />
              Custom Transition Curve Editor (Pair Mixes)
            </h2>
            <p className="text-xs text-slate-400">
              Draw custom automation curves for Volume, Bass EQ, Filters, Stems, and Echo. Auto DJ & Real DJ play your
              saved transition whenever these two songs meet!
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => setOutDeck(outDeck === 'A' ? 'B' : 'A')}
              className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-slate-200"
            >
              Direction: Deck {outDeck} → Deck {inDeck}
            </button>
            <select
              value={spec.beats}
              onChange={(e) => setSpec((s) => ({ ...s, beats: Number(e.target.value) }))}
              className="bg-[#080a0f] border border-white/10 rounded-xl px-2.5 py-1.5 text-xs font-bold text-white"
            >
              {[8, 16, 32, 48, 64].map((b) => (
                <option key={b} value={b}>
                  {b} beats ({b / 4} bars)
                </option>
              ))}
            </select>
            <button
              onClick={() => setSpec(defaultMix(spec.beats))}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-xs text-slate-300"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Reset Preset
            </button>
          </div>
        </div>

        {/* Active Deck Pair Banner */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
          <div className="rounded-xl bg-amber-500/10 border border-amber-500/25 px-3 py-2 text-xs">
            <span className="font-black text-amber-400">OUTGOING (Deck {outDeck}): </span>
            <span className="text-white font-semibold">{deckOut?.title || 'Empty — load a song on Deck A'}</span>
            {deckOut?.bpm && <span className="ml-2 font-mono text-slate-400">{deckOut.bpm} BPM</span>}
          </div>
          <div className="rounded-xl bg-cyan-500/10 border border-cyan-500/25 px-3 py-2 text-xs">
            <span className="font-black text-cyan-400">INCOMING (Deck {inDeck}): </span>
            <span className="text-white font-semibold">{deckIn?.title || 'Empty — load a song on Deck B'}</span>
            {deckIn?.bpm && <span className="ml-2 font-mono text-slate-400">{deckIn.bpm} BPM</span>}
          </div>
        </div>

        {/* Lane Picker */}
        <div className="flex flex-wrap gap-1.5">
          {LANE_DEFS.map((l) => {
            const hasPoints = Boolean(spec.lanes[l.id]?.length);
            return (
              <button
                key={l.id}
                onClick={() => setActiveLane(l.id)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition flex items-center gap-1.5 ${
                  activeLane === l.id
                    ? 'bg-white/15 text-white border-white/30'
                    : 'bg-[#090c12] text-slate-400 border-white/10 hover:text-slate-200'
                }`}
              >
                <span className="w-2 h-2 rounded-full" style={{ background: l.color }} />
                {l.label}
                {hasPoints && <span className="text-[9px] text-emerald-400">●</span>}
              </button>
            );
          })}
        </div>

        {/* Interactive SVG Curve Canvas */}
        <div className="rounded-xl bg-[#05070b] border border-white/10 p-3 flex flex-col gap-2">
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span>
              Editing <strong style={{ color: laneDef.color }}>{laneDef.label}</strong> — Click anywhere on the grid to
              add/move curve keyframes
            </span>
            <button
              onClick={() =>
                setSpec((prev) => {
                  const lanes = { ...prev.lanes };
                  delete lanes[activeLane];
                  return { ...prev, lanes };
                })
              }
              className="text-rose-300 hover:text-rose-200 flex items-center gap-1"
            >
              <Trash2 className="w-3 h-3" /> Clear Lane
            </button>
          </div>

          <svg
            viewBox="0 0 800 220"
            onClick={handleSvgClick}
            className="w-full h-[220px] cursor-crosshair select-none rounded-lg bg-[#070a10]"
          >
            {/* Vertical bar grid lines */}
            {Array.from({ length: spec.beats / 4 + 1 }).map((_, bar) => {
              const x = ((bar * 4) / spec.beats) * 800;
              return (
                <g key={bar}>
                  <line x1={x} y1={0} x2={x} y2={220} stroke="rgba(255,255,255,0.09)" strokeWidth={1} />
                  <text x={x + 4} y={14} fill="rgba(148,163,184,0.6)" fontSize={10} fontFamily="monospace">
                    Bar {bar + 1}
                  </text>
                </g>
              );
            })}
            {/* Horizontal center & guide lines */}
            {[0.25, 0.5, 0.75].map((f) => (
              <line
                key={f}
                x1={0}
                y1={f * 220}
                x2={800}
                y2={f * 220}
                stroke="rgba(255,255,255,0.05)"
                strokeDasharray="4 4"
              />
            ))}

            {/* Background faded curves for other active lanes */}
            {LANE_DEFS.filter((l) => l.id !== activeLane && spec.lanes[l.id]?.length).map((l) => {
              const pts = spec.lanes[l.id]
                .map(([b, v]) => {
                  const x = (b / spec.beats) * 800;
                  const y = (1 - (v - l.min) / (l.max - l.min)) * 184 + 24;
                  return `${x},${y}`;
                })
                .join(' ');
              return (
                <polyline
                  key={l.id}
                  points={pts}
                  fill="none"
                  stroke={l.color}
                  strokeOpacity={0.28}
                  strokeWidth={2}
                />
              );
            })}

            {/* Active lane curve */}
            {points.length > 0 && (
              <polyline
                points={points
                  .map(([b, v]) => {
                    const x = (b / spec.beats) * 800;
                    const y = (1 - (v - laneDef.min) / (laneDef.max - laneDef.min)) * 184 + 24;
                    return `${x},${y}`;
                  })
                  .join(' ')}
                fill="none"
                stroke={laneDef.color}
                strokeWidth={3}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}

            {/* Keyframe dots */}
            {points.map(([b, v], idx) => {
              const x = (b / spec.beats) * 800;
              const y = (1 - (v - laneDef.min) / (laneDef.max - laneDef.min)) * 184 + 24;
              return (
                <circle
                  key={idx}
                  cx={x}
                  cy={y}
                  r={6}
                  fill="#05070b"
                  stroke={laneDef.color}
                  strokeWidth={2.5}
                />
              );
            })}
          </svg>
        </div>

        {/* Action Buttons + Preview Player */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={preview}
            disabled={!canEdit || previewing}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/40 text-cyan-200 text-xs font-bold disabled:opacity-35"
          >
            <Headphones className="w-4 h-4" />
            {previewing ? 'Rendering Preview…' : 'Preview Transition Audio'}
          </button>
          <button
            onClick={saveMix}
            disabled={!canEdit}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 text-slate-950 font-black text-xs hover:brightness-110 disabled:opacity-35"
          >
            <Save className="w-4 h-4" /> Save for This Pair
          </button>
          <button
            onClick={playNow}
            disabled={!canEdit}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 text-emerald-200 text-xs font-bold disabled:opacity-35"
          >
            <Play className="w-4 h-4" /> Perform Live on Next Bar
          </button>
          <audio ref={audioRef} controls className="h-8 ml-auto max-w-xs" />
        </div>
      </div>

      {/* Saved Pair Mixes Table */}
      <div className="studio-panel rounded-2xl p-4 flex flex-col gap-2">
        <h3 className="text-xs font-black tracking-widest uppercase text-slate-300">
          Saved Pair Mixes ({savedMixes.length})
        </h3>
        {savedMixes.length === 0 ? (
          <div className="text-xs text-slate-500 py-4">
            No saved pair mixes yet. Import a Data Repo or save custom curves above.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2 max-h-[260px] overflow-y-auto">
            {savedMixes.slice(0, 30).map((m) => (
              <div
                key={m.pair}
                className="rounded-xl bg-[#090c12] border border-white/10 px-3 py-2 text-xs flex flex-col gap-1"
              >
                <div className="font-semibold text-white truncate">{m.out || m.pair.split('\n')[0]}</div>
                <div className="text-cyan-300 truncate">→ {m.in || m.pair.split('\n')[1]}</div>
                <div className="text-[10px] font-mono text-slate-400">
                  {m.mix?.beats} beats · {Object.keys(m.mix?.lanes || {}).length} curves
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
