import React, { useState } from 'react';
import {
  Disc,
  FastForward,
  Lock,
  Pause,
  Play,
  Repeat,
  Rewind,
  RotateCcw,
  Trash2,
  Zap,
} from 'lucide-react';
import { formatClock } from '../api/client';
import type { DeckState } from '../api/types';
import type { UiLang } from '../i18n';
import { JogWheel } from './JogWheel';
import { PartPads } from './PartPads';
import { SHARED } from '../lib/where';

interface DeckPanelProps {
  deck: DeckState;
  isMaster: boolean;
  stemsEnabled: boolean;
  proMode: boolean;
  lang: UiLang;
  onCmd: (body: Record<string, unknown>) => void;
  onOpenLibraryForDeck: (deck: 'A' | 'B') => void;
}

const HOTCUE_COLORS = [
  '#2fe07a',
  '#38bdf8',
  '#f59e0b',
  '#ec4899',
  '#a855f7',
  '#ef4444',
  '#14b8a6',
  '#eab308',
];

const STEM_META: Array<{ id: string; label: string; color: string; extra?: boolean }> = [
  { id: 'drums', label: 'Drums', color: '#f59e6e' },
  { id: 'bass', label: 'Bass', color: '#7c5cbf' },
  { id: 'vocals', label: 'Vocals', color: '#f472b6' },
  { id: 'other', label: 'Music', color: '#4ade80' },
  { id: 'guitar', label: 'Guitar', color: '#fbbf24', extra: true },
  { id: 'piano', label: 'Piano', color: '#a78bfa', extra: true },
];

export const DeckPanel: React.FC<DeckPanelProps> = ({
  deck,
  isMaster,
  stemsEnabled,
  proMode,
  lang,
  onCmd,
  onOpenLibraryForDeck,
}) => {
  const [padTab, setPadTab] = useState<'hotcue' | 'loop' | 'jump'>('hotcue');
  const accent = deck.name === 'A' ? '#f59e6e' : '#a78bfa';
  const d = deck.name;

  const liveBpm = deck.bpm ? deck.bpm * (1 + deck.pitch / 100) : null;
  const remaining = Math.max(0, (deck.duration || 0) - (deck.pos || 0));
  const visibleStems = STEM_META.filter((s) => !s.extra || deck.stems.extra);

  const toggleStem = (stemId: string) => {
    const cur = deck.stems.gain[stemId] ?? 1;
    onCmd({ op: 'set', deck: d, param: `stem_${stemId}`, value: cur > 0.1 ? 0 : 1 });
  };

  return (
    <div
      className="studio-panel rounded-2xl p-4 flex flex-col gap-3 min-w-0"
      style={
        deck.playing
          ? { boxShadow: `0 0 0 1px ${accent}44, var(--shadow-md)` }
          : undefined
      }
    >
      {/* Deck header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="w-7 h-7 rounded-lg font-black text-sm flex items-center justify-center shrink-0"
            style={{
              background: isMaster ? accent : 'rgba(255,255,255,0.06)',
              color: isMaster ? '#07090d' : accent,
              boxShadow: isMaster ? `0 0 14px ${accent}66` : 'none',
            }}
          >
            {d}
          </span>
          <div className="min-w-0">
            <div className="text-sm font-bold text-white truncate">
              {deck.loading ? `Loading ${deck.loading}…` : deck.title || `Deck ${d} Empty`}
            </div>
            <div className="text-[11px] text-slate-400 truncate flex items-center gap-2">
              <span>{deck.artist || (deck.loaded ? 'Local Audio' : 'Drop a track or load from Library')}</span>
              {deck.camelot && (
                <span className="px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-300 font-bold text-[10px]">
                  {deck.camelot}
                </span>
              )}
              {deck.mood?.name && (
                <span className="px-1.5 py-0.2 rounded bg-purple-500/20 text-purple-300 text-[10px] uppercase">
                  {deck.mood.name}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="text-right font-mono tabular-nums">
            <div className="text-base font-black leading-none text-white">
              {liveBpm ? liveBpm.toFixed(1) : '—'}
            </div>
            <div className="text-[10px] text-slate-400">
              {deck.loaded ? `-${formatClock(remaining)}` : 'BPM'}
            </div>
          </div>
        </div>
      </div>

      {deck.error && (
        <div className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-lg px-2.5 py-1.5">
          {deck.error}
        </div>
      )}

      {deck.loaded && (
        <PartPads
          deck={deck}
          lang={lang}
          onPart={(index, atEnd) => onCmd({ op: 'part', deck: d, index, when: atEnd ? 'end' : 'bar' })}
        />
      )}

      {/* Jog Wheel + Pitch Strip */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex-1 flex flex-col items-center">
          <JogWheel
            deck={deck}
            accent={accent}
            onScratch={(speed) => onCmd({ op: 'scratch', deck: d, value: speed })}
            onBend={(amount) => onCmd({ op: 'bend', deck: d, value: amount })}
          />
          {/* Quick deck actions under jog */}
          <div className="flex flex-wrap items-center justify-center gap-1.5 mt-1">
            <button
              onClick={() => onCmd({ op: 'sync', deck: d })}
              className={`px-2 py-1 rounded-md text-[10px] font-extrabold tracking-wider border transition ${
                deck.sync
                  ? 'bg-cyan-400 text-slate-950 border-cyan-300 shadow-[0_0_12px_rgba(34,211,238,0.5)]'
                  : 'bg-white/5 text-slate-300 border-white/10 hover:bg-white/10'
              }`}
            >
              SYNC
            </button>
            <button
              onClick={() => onCmd({ op: 'master', deck: d })}
              className={`px-2 py-1 rounded-md text-[10px] font-extrabold tracking-wider border transition ${
                isMaster
                  ? 'bg-amber-400 text-slate-950 border-amber-300'
                  : 'bg-white/5 text-slate-300 border-white/10 hover:bg-white/10'
              }`}
            >
              MASTER
            </button>
            <button
              onClick={() => onCmd({ op: 'flag', deck: d, name: 'keylock' })}
              className={`flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-extrabold tracking-wider border transition ${
                deck.keylock
                  ? 'bg-emerald-400/20 text-emerald-300 border-emerald-400/40'
                  : 'bg-white/5 text-slate-400 border-white/10 hover:bg-white/10'
              }`}
              title="Rubber Band Key Lock (change tempo without shifting pitch)"
            >
              <Lock className="w-2.5 h-2.5" />
              KEY
            </button>
            {proMode && (
              <>
                <button
                  onClick={() => onCmd({ op: 'flag', deck: d, name: 'slip' })}
                  className={`px-2 py-1 rounded-md text-[10px] font-extrabold tracking-wider border transition ${
                    deck.slip
                      ? 'bg-purple-500/25 text-purple-200 border-purple-400/50'
                      : 'bg-white/5 text-slate-400 border-white/10 hover:bg-white/10'
                  }`}
                >
                  SLIP
                </button>
                <button
                  onClick={() => onCmd({ op: 'brake', deck: d, spinback: false })}
                  disabled={!deck.playing}
                  className="px-2 py-1 rounded-md text-[10px] font-bold bg-white/5 text-slate-300 border border-white/10 hover:bg-white/10 disabled:opacity-35"
                  title="Turntable Vinyl Brake"
                >
                  BRAKE
                </button>
                <button
                  onClick={() => onCmd({ op: 'brake', deck: d, spinback: true })}
                  disabled={!deck.playing}
                  className="px-2 py-1 rounded-md text-[10px] font-bold bg-white/5 text-slate-300 border border-white/10 hover:bg-white/10 disabled:opacity-35"
                  title="Vinyl Spinback"
                >
                  SPIN
                </button>
              </>
            )}
          </div>
        </div>

        {/* Pitch Fader */}
        <div className="flex flex-col items-center gap-1.5 px-1">
          <span className="text-[9px] font-bold tracking-widest text-slate-400">TEMPO</span>
          <input
            type="range"
            min={-deck.range}
            max={deck.range}
            step={0.05}
            value={deck.pitch}
            onChange={(e) => onCmd({ op: 'set', deck: d, param: 'pitch', value: parseFloat(e.target.value) })}
            onDoubleClick={() => onCmd({ op: 'set', deck: d, param: 'pitch', value: 0 })}
            className="dj-vfader pitch h-[155px] w-7"
            title="Tempo pitch fader (double-click to reset)"
          />
          <span className="text-[10px] font-mono tabular-nums font-bold text-slate-200">
            {deck.pitch >= 0 ? '+' : ''}
            {deck.pitch.toFixed(1)}%
          </span>
          <button
            onClick={() => {
              const ranges = [6, 8, 16, 50];
              const next = ranges[(ranges.indexOf(deck.range) + 1) % ranges.length];
              onCmd({ op: 'set', deck: d, param: 'range', value: next });
            }}
            className="px-1.5 py-0.5 rounded bg-white/5 hover:bg-white/10 text-[9px] font-mono text-slate-400"
          >
            ±{deck.range}%
          </button>
        </div>
      </div>

      {/* Live Stem Isolation Pads */}
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-bold tracking-widest uppercase text-slate-400 flex items-center gap-1.5">
            <Zap className="w-3 h-3 text-pink-400" />
            AI Stems
            {deck.stems.status === 'separating' && (
              <span className="text-[9px] px-1.5 py-0.5 rounded bg-pink-500/20 text-pink-300 animate-pulse">
                Separating live…
              </span>
            )}
            {deck.stems.status === 'ready' && (
              <span className="text-[9px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300">
                {deck.stems.extra ? '6-Stem Ready' : '4-Stem Ready'}
              </span>
            )}
            {!stemsEnabled && (
              <span className="text-[9px] text-slate-500">(Install Demucs in Prep Lab)</span>
            )}
          </span>
          {deck.stems.status === 'ready' && (
            <button
              onClick={() =>
                visibleStems.forEach((s) => onCmd({ op: 'set', deck: d, param: `stem_${s.id}`, value: 1 }))
              }
              className="text-[10px] text-slate-400 hover:text-white flex items-center gap-0.5"
            >
              <RotateCcw className="w-2.5 h-2.5" /> Reset
            </button>
          )}
        </div>
        <div className={`grid gap-1.5 ${visibleStems.length > 4 ? 'grid-cols-3' : 'grid-cols-4'}`}>
          {visibleStems.map((s) => {
            const val = deck.stems.gain[s.id] ?? 1;
            const active = val > 0.1;
            const ready = deck.stems.status === 'ready' && stemsEnabled;
            return (
              <div
                key={s.id}
                className={`rounded-lg border p-1.5 flex flex-col gap-1 transition ${
                  !ready
                    ? 'opacity-40 bg-black/30 border-white/5'
                    : active
                      ? 'bg-[#10141d] border-white/15'
                      : 'bg-black/50 border-white/5 opacity-60'
                }`}
                style={ready && active ? { boxShadow: `inset 0 0 0 1px ${s.color}55` } : undefined}
              >
                <button
                  disabled={!ready}
                  onClick={() => toggleStem(s.id)}
                  className="text-[10px] font-extrabold tracking-wider text-center w-full"
                  style={{ color: ready && active ? s.color : '#64748b' }}
                >
                  {s.label}
                </button>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  disabled={!ready}
                  value={val}
                  onChange={(e) =>
                    onCmd({ op: 'set', deck: d, param: `stem_${s.id}`, value: parseFloat(e.target.value) })
                  }
                  className="w-full h-1 accent-pink-400 cursor-pointer"
                />
              </div>
            );
          })}
        </div>
      </div>

      {/* Transport + Performance Pads */}
      <div className="flex items-end gap-3 pt-1">
        {/* Big CUE & PLAY buttons */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            onPointerDown={() => onCmd({ op: 'cue', deck: d, down: true })}
            onPointerUp={() => onCmd({ op: 'cue', deck: d, down: false })}
            disabled={!deck.loaded}
            className="w-14 h-14 rounded-full font-black text-xs tracking-wider border-2 border-black bg-gradient-to-b from-[#2b303a] to-[#171a21] text-amber-400 shadow-[0_0_0_2px_rgba(255,138,28,0.45),0_6px_16px_rgba(0,0,0,0.6)] active:scale-95 transition disabled:opacity-35"
          >
            CUE
          </button>
          <button
            onClick={() => onCmd({ op: 'play', deck: d })}
            disabled={!deck.loaded}
            className={`w-14 h-14 rounded-full flex items-center justify-center border-2 border-black bg-gradient-to-b from-[#2b303a] to-[#171a21] active:scale-95 transition disabled:opacity-35 ${
              deck.playing
                ? 'text-emerald-400 shadow-[0_0_0_2px_#2fe07a,0_0_20px_rgba(47,224,122,0.55)]'
                : 'text-emerald-300 shadow-[0_0_0_2px_rgba(47,224,122,0.35),0_6px_16px_rgba(0,0,0,0.6)]'
            }`}
          >
            {deck.playing ? <Pause className="w-6 h-6" /> : <Play className="w-6 h-6 ml-0.5" />}
          </button>
        </div>

        {/* Performance Pads (Hotcues / Auto-Loop / Beat Jump) */}
        <div className="flex-1 min-w-0 flex flex-col gap-1.5">
          <div className="flex items-center gap-1">
            {(['hotcue', 'loop', 'jump'] as const).map((tab) => (
              <button
                key={tab}
                onClick={() => setPadTab(tab)}
                className={`px-2 py-0.5 rounded text-[9px] font-extrabold uppercase tracking-wider border ${
                  padTab === tab
                    ? 'border-amber-400/60 text-amber-300 bg-amber-500/10'
                    : 'border-white/10 text-slate-400 hover:text-slate-200'
                }`}
              >
                {tab === 'hotcue' ? 'Hot Cue' : tab === 'loop' ? 'Auto Loop' : 'Beat Jump'}
              </button>
            ))}
          </div>

          {padTab === 'hotcue' && (
            <div className="grid grid-cols-4 gap-1.5">
              {Array.from({ length: proMode ? 8 : 4 }).map((_, idx) => {
                const setAt = deck.hotcues[idx];
                const col = HOTCUE_COLORS[idx];
                return (
                  <button
                    key={idx}
                    disabled={!deck.loaded}
                    onClick={(e) => onCmd({ op: 'hotcue', deck: d, index: idx, clear: e.shiftKey })}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      onCmd({ op: 'hotcue', deck: d, index: idx, clear: true });
                    }}
                    className="h-9 rounded-lg border text-[10px] font-extrabold transition active:scale-95 disabled:opacity-30"
                    style={{
                      borderColor: setAt !== null ? col : 'rgba(255,255,255,0.1)',
                      background: setAt !== null ? `${col}33` : '#0d1017',
                      color: setAt !== null ? '#fff' : '#64748b',
                    }}
                    title={setAt !== null ? `Jump to Cue ${idx + 1} (${formatClock(setAt)}). Right-click or Shift+Click to clear` : `Set Hot Cue ${idx + 1}`}
                  >
                    {setAt !== null ? formatClock(setAt) : `C${idx + 1}`}
                  </button>
                );
              })}
            </div>
          )}

          {padTab === 'loop' && (
            <div className="grid grid-cols-4 gap-1.5">
              {[0.5, 1, 2, 4, 8, 16].slice(0, proMode ? 6 : 4).map((b) => {
                const beatS = deck.bpm ? 60 / deck.bpm : 0.5;
                const active =
                  deck.loop?.on &&
                  deck.loop.out !== null &&
                  Math.abs(deck.loop.out - deck.loop.in - b * beatS) < 0.04;
                return (
                  <button
                    key={b}
                    disabled={!deck.loaded}
                    onClick={() => onCmd({ op: 'loop', deck: d, beats: b })}
                    className={`h-9 rounded-lg border text-[10px] font-extrabold transition active:scale-95 disabled:opacity-30 ${
                      active
                        ? 'bg-amber-500 text-slate-950 border-amber-300 shadow-[0_0_12px_rgba(255,138,28,0.5)]'
                        : 'bg-[#0d1017] text-slate-300 border-white/10 hover:border-amber-400/50'
                    }`}
                  >
                    {b < 1 ? `1/${1 / b}` : b}B
                  </button>
                );
              })}
              {proMode && (
                <>
                  <button
                    disabled={!deck.loop?.on}
                    onClick={() => onCmd({ op: 'loop_half', deck: d })}
                    className="h-9 rounded-lg border border-white/10 bg-[#0d1017] text-[10px] font-bold text-slate-300 hover:bg-white/10 disabled:opacity-30"
                  >
                    ½×
                  </button>
                  <button
                    disabled={!deck.loop?.on}
                    onClick={() => onCmd({ op: 'loop_exit', deck: d })}
                    className="h-9 rounded-lg border border-rose-500/30 bg-rose-500/10 text-[10px] font-bold text-rose-300 hover:bg-rose-500/20 disabled:opacity-30 flex items-center justify-center gap-0.5"
                  >
                    <Repeat className="w-3 h-3" /> EXIT
                  </button>
                </>
              )}
            </div>
          )}

          {padTab === 'jump' && (
            <div className="grid grid-cols-4 gap-1.5">
              {[-16, -4, 4, 16].map((beats) => (
                <button
                  key={beats}
                  disabled={!deck.loaded}
                  onClick={() => onCmd({ op: 'beat_jump', deck: d, beats })}
                  className="h-9 rounded-lg border border-cyan-500/25 bg-[#0d1017] text-[10px] font-extrabold text-cyan-300 hover:bg-cyan-500/15 active:scale-95 disabled:opacity-30 flex items-center justify-center gap-0.5"
                >
                  {beats < 0 ? <Rewind className="w-3 h-3" /> : <FastForward className="w-3 h-3" />}
                  {beats > 0 ? `+${beats}` : beats}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Bottom Deck Load / Eject Bar */}
      <div className="flex items-center gap-2 pt-1 border-t border-white/5">
        {!SHARED && (
        <button
          onClick={() => onOpenLibraryForDeck(d === 'B' ? 'B' : 'A')}
          className="flex-1 py-1.5 px-3 rounded-lg bg-white/5 hover:bg-white/10 text-xs font-semibold text-slate-200 flex items-center justify-center gap-1.5 transition"
        >
          <Disc className="w-3.5 h-3.5" style={{ color: accent }} />
          Browse Library
        </button>
        )}
        <button
          onClick={() => onCmd({ op: 'load_next', deck: d })}
          className="py-1.5 px-3 rounded-lg bg-white/5 hover:bg-white/10 text-xs font-semibold text-slate-300 transition"
          title="Load next track from queue"
        >
          Load Queue
        </button>
        {deck.loaded && (
          <button
            onClick={() => onCmd({ op: 'eject', deck: d })}
            className="p-1.5 rounded-lg bg-white/5 hover:bg-rose-500/20 text-slate-400 hover:text-rose-300 transition"
            title="Eject deck"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );
};
