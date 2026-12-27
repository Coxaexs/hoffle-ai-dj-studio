import React from 'react';
import { Flame, Sparkles, Volume2 } from 'lucide-react';
import type { BoothState } from '../api/types';
import { RotaryKnob } from './RotaryKnob';

interface MixerPanelProps {
  state: BoothState;
  proMode: boolean;
  onCmd: (body: Record<string, unknown>) => void;
}

const VU_SEGMENTS = 14;

const VuMeter: React.FC<{ level: number; height?: string }> = ({ level, height = 'h-[126px]' }) => {
  const lit = Math.round(Math.min(1, level) * VU_SEGMENTS);
  return (
    <div className={`flex flex-col-reverse gap-[2px] w-2 ${height} py-0.5`}>
      {Array.from({ length: VU_SEGMENTS }).map((_, i) => {
        const on = i < lit;
        const color = i >= 12 ? '#ff3d5a' : i >= 9 ? '#ffb020' : '#2fe07a';
        return (
          <div
            key={i}
            className="flex-1 rounded-[1px] transition-colors duration-75"
            style={{ background: on ? color : 'rgba(255,255,255,0.06)' }}
          />
        );
      })}
    </div>
  );
};

const FX_TYPES = ['echo', 'delay', 'reverb', 'flanger', 'roll', 'trans'];
const FX_BEAT_LABELS = ['1/8', '1/4', '1/2', '3/4', '1', '2', '4', '8'];
const COLOR_FX = ['filter', 'space', 'dub_echo', 'crush', 'noise'];
const SAMPLES = [
  { id: 'horn', label: 'HORN' },
  { id: 'siren', label: 'SIREN' },
  { id: 'boom', label: '808' },
  { id: 'riser', label: 'RISER' },
  { id: 'clap', label: 'CLAP' },
  { id: 'laser', label: 'LASER' },
  { id: 'rewind', label: 'REWIND' },
  { id: 'scratch', label: 'SCRATCH' },
];
const CLUB_MOVES = [
  { id: 'drop', label: 'Build & Drop' },
  { id: 'acapella', label: 'Acapella' },
  { id: 'break', label: 'Beat Break' },
  { id: 'stutter', label: 'Stutter' },
  { id: 'echo', label: 'Echo Throw' },
];

export const MixerPanel: React.FC<MixerPanelProps> = ({ state, proMode, onCmd }) => {
  const deckA = state.decks.A;
  const deckB = state.decks.B;
  const { mixer, fx } = state;

  const renderChannel = (deck: typeof deckA, accent: string) => (
    <div className="flex flex-col items-center gap-2">
      <span className="text-[11px] font-black tracking-widest" style={{ color: accent }}>
        CH {deck.name}
      </span>

      {proMode && (
        <RotaryKnob
          label="TRIM"
          value={deck.trim}
          min={-12}
          max={12}
          defaultValue={0}
          color={accent}
          size={38}
          formatValue={(v) => `${v >= 0 ? '+' : ''}${v.toFixed(0)}`}
          onChange={(v) => onCmd({ op: 'set', deck: deck.name, param: 'trim', value: v })}
        />
      )}

      <RotaryKnob
        label="HIGH"
        value={deck.eq.hi}
        min={-26}
        max={6}
        defaultValue={0}
        color="#f8fafc"
        size={40}
        formatValue={(v) => (v <= -25.5 ? 'KILL' : `${v >= 0 ? '+' : ''}${v.toFixed(0)}`)}
        onChange={(v) => onCmd({ op: 'set', deck: deck.name, param: 'eq_hi', value: v })}
      />
      <RotaryKnob
        label="MID"
        value={deck.eq.mid}
        min={-26}
        max={6}
        defaultValue={0}
        color="#ff9a2e"
        size={40}
        formatValue={(v) => (v <= -25.5 ? 'KILL' : `${v >= 0 ? '+' : ''}${v.toFixed(0)}`)}
        onChange={(v) => onCmd({ op: 'set', deck: deck.name, param: 'eq_mid', value: v })}
      />
      <RotaryKnob
        label="LOW"
        value={deck.eq.low}
        min={-26}
        max={6}
        defaultValue={0}
        color="#3b82f6"
        size={40}
        formatValue={(v) => (v <= -25.5 ? 'KILL' : `${v >= 0 ? '+' : ''}${v.toFixed(0)}`)}
        onChange={(v) => onCmd({ op: 'set', deck: deck.name, param: 'eq_low', value: v })}
      />
      <RotaryKnob
        label={deck.color_fx.toUpperCase().slice(0, 6)}
        value={deck.color}
        min={-1}
        max={1}
        defaultValue={0}
        color="#a855f7"
        size={40}
        formatValue={(v) => (Math.abs(v) < 0.03 ? 'OFF' : `${Math.round(v * 100)}%`)}
        onChange={(v) => onCmd({ op: 'set', deck: deck.name, param: 'color', value: v })}
      />

      {proMode && (
        <select
          value={deck.color_fx}
          onChange={(e) => onCmd({ op: 'set', deck: deck.name, param: 'color_fx', value: e.target.value })}
          className="text-[9px] font-bold uppercase bg-[#0a0d13] border border-white/10 rounded px-1 py-0.5 text-slate-300"
        >
          {COLOR_FX.map((cfx) => (
            <option key={cfx} value={cfx}>
              {cfx.replace('_', ' ')}
            </option>
          ))}
        </select>
      )}

      <div className="flex items-end gap-1.5 mt-1">
        <VuMeter level={deck.level} />
        <input
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={deck.fader}
          onChange={(e) => onCmd({ op: 'set', deck: deck.name, param: 'fader', value: parseFloat(e.target.value) })}
          className="dj-vfader h-[126px] w-7"
          title={`Deck ${deck.name} Channel Fader`}
        />
      </div>
    </div>
  );

  return (
    <div className="studio-panel rounded-2xl p-3.5 flex flex-col gap-3 min-w-0">
      {/* Main 2-channel + Center Master/FX Grid */}
      <div className="grid grid-cols-[1fr_minmax(108px,124px)_1fr] gap-2 items-start">
        {renderChannel(deckA, '#f59e6e')}

        {/* Center Master & Beat FX column */}
        <div className="flex flex-col items-center gap-2.5">
          <div className="flex items-center gap-1 text-[10px] font-black tracking-widest text-slate-400">
            <Volume2 className="w-3 h-3 text-amber-400" />
            MASTER
          </div>

          <RotaryKnob
            label="LEVEL"
            value={mixer.master}
            min={0}
            max={1.2}
            defaultValue={0.85}
            color="#2fe07a"
            bipolar={false}
            size={44}
            formatValue={(v) => `${Math.round(v * 100)}%`}
            onChange={(v) => onCmd({ op: 'set_mixer', param: 'master', value: v })}
          />

          {/* Stereo Master Peak Meters */}
          <div className="flex items-center gap-1.5 px-2 py-1.5 rounded-lg bg-[#080a0f] border border-white/5">
            <VuMeter level={mixer.level?.[0] || 0} height="h-[92px]" />
            <VuMeter level={mixer.level?.[1] || 0} height="h-[92px]" />
          </div>

          {/* Beat FX Unit */}
          {proMode && (
            <div className="w-full rounded-xl bg-[#0a0d13] border border-white/10 p-2 flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[9px] font-extrabold tracking-widest text-cyan-300">BEAT FX</span>
                <select
                  value={fx.target}
                  onChange={(e) => onCmd({ op: 'fx', target: e.target.value })}
                  className="text-[9px] font-bold bg-black/50 border border-white/10 rounded px-1 text-slate-300"
                >
                  <option value="master">MST</option>
                  <option value="A">CH A</option>
                  <option value="B">CH B</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-1">
                {FX_TYPES.map((t) => (
                  <button
                    key={t}
                    onClick={() => onCmd({ op: 'fx', type: t })}
                    className={`py-0.5 rounded text-[9px] font-bold uppercase ${
                      fx.type === t
                        ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-400/50'
                        : 'bg-white/5 text-slate-400 hover:text-white'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
              <div className="flex items-center justify-between gap-1 text-[10px]">
                <button
                  onClick={() => onCmd({ op: 'fx', beat: Math.max(0, fx.beat - 1) })}
                  className="px-1.5 py-0.5 rounded bg-white/5 hover:bg-white/10 text-slate-300"
                >
                  −
                </button>
                <span className="font-mono font-bold text-white">{FX_BEAT_LABELS[fx.beat] || '1/2'}</span>
                <button
                  onClick={() => onCmd({ op: 'fx', beat: Math.min(FX_BEAT_LABELS.length - 1, fx.beat + 1) })}
                  className="px-1.5 py-0.5 rounded bg-white/5 hover:bg-white/10 text-slate-300"
                >
                  +
                </button>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={fx.level}
                onChange={(e) => onCmd({ op: 'fx', level: parseFloat(e.target.value) })}
                className="w-full h-1 accent-cyan-400"
              />
              <button
                onClick={() => onCmd({ op: 'fx', on: !fx.on })}
                className={`w-full py-1.5 rounded-full text-[10px] font-black tracking-widest transition ${
                  fx.on
                    ? 'bg-cyan-400 text-slate-950 shadow-[0_0_16px_rgba(34,211,238,0.65)]'
                    : 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/30 hover:bg-cyan-500/25'
                }`}
              >
                {fx.on ? 'FX ON' : 'FX'}
              </button>
            </div>
          )}
        </div>

        {renderChannel(deckB, '#a78bfa')}
      </div>

      {/* Crossfader */}
      <div className="flex flex-col gap-1.5 pt-2 border-t border-[var(--line)]">
        <div className="flex items-center justify-between text-[10px] font-bold text-[var(--muted)]">
          <span className="text-[#f59e6e]">A</span>
          <button
            onClick={() =>
              onCmd({ op: 'set_mixer', param: 'xf_curve', value: mixer.xf_curve === 'smooth' ? 'sharp' : 'smooth' })
            }
            className="text-[10px] font-semibold px-2 py-0.5 rounded-lg bg-[var(--panel)] hover:bg-[var(--surface-2)] text-[var(--ink-2)]"
          >
            Crossfader: {mixer.xf_curve}
          </button>
          <span className="text-[#a78bfa]">B</span>
        </div>
        <input
          type="range"
          min={-1}
          max={1}
          step={0.01}
          value={mixer.xfader}
          onChange={(e) => onCmd({ op: 'set_mixer', param: 'xfader', value: parseFloat(e.target.value) })}
          onDoubleClick={() => onCmd({ op: 'set_mixer', param: 'xfader', value: 0 })}
          className="dj-hfader w-full"
          title="Crossfader (double-click to center)"
        />
      </div>

      {/* Club Performance Moves & Sampler Pads */}
      <div className="flex flex-col gap-2 pt-2 border-t border-white/5">
        <div className="flex items-center gap-1.5 text-[10px] font-bold tracking-widest uppercase text-slate-400">
          <Flame className="w-3 h-3 text-amber-400" />
          Live Club Moves
        </div>
        <div className="flex flex-wrap gap-1">
          {CLUB_MOVES.map((m) => (
            <button
              key={m.id}
              onClick={() => onCmd({ op: 'club_move', move: m.id })}
              className="flex-1 min-w-[66px] py-1 px-1.5 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/25 text-[10px] font-bold text-amber-200 transition active:scale-95"
            >
              {m.label}
            </button>
          ))}
        </div>

        {proMode && (
          <>
            <div className="flex items-center justify-between text-[10px] font-bold tracking-widest uppercase text-slate-400 mt-1">
              <span className="flex items-center gap-1">
                <Sparkles className="w-3 h-3 text-purple-400" />
                Sampler
              </span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={mixer.sampler}
                onChange={(e) => onCmd({ op: 'set_mixer', param: 'sampler', value: parseFloat(e.target.value) })}
                className="w-20 h-1 accent-purple-400"
                title="Sampler volume"
              />
            </div>
            <div className="grid grid-cols-4 gap-1">
              {SAMPLES.map((s) => (
                <button
                  key={s.id}
                  onClick={() => onCmd({ op: 'sample', name: s.id })}
                  className="py-1.5 rounded-lg bg-[#0d1017] hover:bg-purple-500/20 border border-white/10 hover:border-purple-400/50 text-[9px] font-extrabold tracking-wider text-slate-300 hover:text-white active:scale-95 transition"
                >
                  {s.label}
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
};
