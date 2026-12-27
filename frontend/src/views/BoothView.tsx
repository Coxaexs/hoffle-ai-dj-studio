import React from 'react';
import { ArrowUpDown, ListMusic, Plus, Sparkles, Trash2 } from 'lucide-react';
import { api, formatClock } from '../api/client';
import type { BoothState, WaveData } from '../api/types';
import { AiControlBar } from '../components/AiControlBar';
import { ClubVisualizer } from '../components/ClubVisualizer';
import { DeckPanel } from '../components/DeckPanel';
import { LyricsTicker } from '../components/LyricsTicker';
import { MixerPanel } from '../components/MixerPanel';
import { WaveformCanvas } from '../components/WaveformCanvas';

interface BoothViewProps {
  state: BoothState;
  waves: { A: WaveData | null; B: WaveData | null };
  proMode: boolean;
  onCmd: (body: Record<string, unknown>) => void;
  onUnlockAudio: () => void;
  onOpenLibraryForDeck: (deck: 'A' | 'B') => void;
  onAddFilesClick: () => void;
  onNotice: (msg: string) => void;
}

export const BoothView: React.FC<BoothViewProps> = ({
  state,
  waves,
  proMode,
  onCmd,
  onUnlockAudio,
  onOpenLibraryForDeck,
  onAddFilesClick,
  onNotice,
}) => {
  const { decks, mixer, transition, crate, auto } = state;
  const masterName = mixer.master_deck || (decks.A.playing ? 'A' : decks.B.playing ? 'B' : 'A');
  const activeDeck = decks[masterName];
  const anyPlaying = decks.A.playing || decks.B.playing;

  const smartOrder = async () => {
    try {
      await api.smartOrderQueue();
      onNotice('Queue reordered harmonically by BPM, Camelot key, and energy arc');
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Reorder failed');
    }
  };

  return (
    <div className="flex flex-col gap-3 max-w-[1620px] mx-auto w-full">
      {/* Master Top Screen: Club Visualizer + Dual RGB Waveforms + Transition Ribbon + Synced Lyrics */}
      <div className="rounded-2xl bg-[#090c11] border border-white/10 p-2.5 shadow-[0_18px_45px_rgba(0,0,0,0.65)] flex flex-col gap-2">
        <ClubVisualizer lights={state.lights} active={anyPlaying && !state.paused} />

        {/* Dual Stacked Waveforms */}
        <div className="rounded-xl overflow-hidden border border-white/10 bg-[#05070b]">
          {/* Deck A Strip */}
          <div className="flex items-center justify-between px-3 py-1 bg-gradient-to-r from-amber-500/10 to-transparent border-b border-white/5 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-black text-amber-400">A</span>
              <span className="font-semibold text-white truncate">{decks.A.title || 'Empty Deck'}</span>
              {decks.A.artist && <span className="text-slate-400 truncate hidden sm:inline">— {decks.A.artist}</span>}
            </div>
            <div className="flex items-center gap-3 font-mono text-[11px] shrink-0">
              {decks.A.camelot && <span className="text-amber-300 font-bold">{decks.A.camelot}</span>}
              <span className="text-slate-300">{decks.A.bpm ? `${(decks.A.bpm * (1 + decks.A.pitch / 100)).toFixed(1)} BPM` : '—'}</span>
              <span className="text-slate-400">
                {formatClock(decks.A.pos)} / {formatClock(decks.A.duration)}
              </span>
            </div>
          </div>
          <WaveformCanvas
            deck={decks.A}
            wave={waves.A}
            accent="#ff8a1c"
            onSeek={(sec) => onCmd({ op: 'seek', deck: 'A', value: sec })}
          />

          {/* AI Transition Status Ribbon */}
          <div className="flex items-center gap-3 px-3 py-1.5 bg-[#080b10] border-y border-white/10 text-[11px]">
            <Sparkles className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            {transition ? (
              <>
                <span className="font-bold text-white shrink-0">
                  {transition.started ? 'MIXING:' : 'PLANNED:'} {transition.label} ({transition.from} → {transition.to})
                  {!transition.started && transition.starts_in_beats != null
                    ? ` in ${Math.max(0, Math.round(transition.starts_in_beats))} beats`
                    : ''}
                </span>
                <div className="flex-1 h-1.5 rounded-full bg-white/10 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-amber-400 to-cyan-400 transition-[width] duration-100"
                    style={{ width: `${Math.round((transition.progress || 0) * 100)}%` }}
                  />
                </div>
                <span className="font-mono text-slate-400 shrink-0">
                  {transition.beats} beats {transition.why ? `· ${transition.why}` : ''}
                </span>
                <button
                  onClick={() => onCmd({ op: 'cancel_mix' })}
                  className="px-2 py-0.5 rounded bg-rose-500/20 text-rose-300 hover:bg-rose-500/30 font-bold text-[10px]"
                >
                  Cancel
                </button>
              </>
            ) : (
              <div className="flex-1 flex items-center justify-between gap-2 text-slate-400 truncate">
                <span className="truncate">
                  {auto.on
                    ? auto.mode === 'real'
                      ? `Real DJ (${auto.vibe.toUpperCase()}) · ${
                          auto.real?.next_title ? `Next up: ${auto.real.next_title}` : 'Listening & planning next phrase…'
                        }`
                      : `Auto DJ (${auto.style}) · Ready for seamless phrase transition`
                    : 'Manual Mode · Full control over both decks'}
                </span>
                {state.loops.length > 0 && (
                  <span className="text-purple-300 font-semibold shrink-0">
                    Loop layer: {state.loops[0].part} ({state.loops[0].title})
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Deck B Strip */}
          <WaveformCanvas
            deck={decks.B}
            wave={waves.B}
            accent="#22d3ee"
            onSeek={(sec) => onCmd({ op: 'seek', deck: 'B', value: sec })}
          />
          <div className="flex items-center justify-between px-3 py-1 bg-gradient-to-r from-cyan-500/10 to-transparent border-t border-white/5 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-black text-cyan-400">B</span>
              <span className="font-semibold text-white truncate">{decks.B.title || 'Empty Deck'}</span>
              {decks.B.artist && <span className="text-slate-400 truncate hidden sm:inline">— {decks.B.artist}</span>}
            </div>
            <div className="flex items-center gap-3 font-mono text-[11px] shrink-0">
              {decks.B.camelot && <span className="text-cyan-300 font-bold">{decks.B.camelot}</span>}
              <span className="text-slate-300">{decks.B.bpm ? `${(decks.B.bpm * (1 + decks.B.pitch / 100)).toFixed(1)} BPM` : '—'}</span>
              <span className="text-slate-400">
                {formatClock(decks.B.pos)} / {formatClock(decks.B.duration)}
              </span>
            </div>
          </div>
        </div>

        {/* Live Synced Word-by-Word Lyrics Ticker */}
        <LyricsTicker deck={activeDeck} onNotice={onNotice} />
      </div>

      {/* AI DJ Command Bar */}
      <AiControlBar state={state} proMode={proMode} onCmd={onCmd} onUnlockAudio={onUnlockAudio} />

      {/* Main Console Grid: Deck A | Center Mixer | Deck B */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(310px,370px)_minmax(0,1fr)] gap-3 items-start">
        <DeckPanel
          deck={decks.A}
          isMaster={masterName === 'A'}
          stemsEnabled={state.stems.available && state.stems.on}
          proMode={proMode}
          onCmd={(b) => {
            onUnlockAudio();
            onCmd(b);
          }}
          onOpenLibraryForDeck={onOpenLibraryForDeck}
        />

        <MixerPanel
          state={state}
          proMode={proMode}
          onCmd={(b) => {
            onUnlockAudio();
            onCmd(b);
          }}
        />

        <DeckPanel
          deck={decks.B}
          isMaster={masterName === 'B'}
          stemsEnabled={state.stems.available && state.stems.on}
          proMode={proMode}
          onCmd={(b) => {
            onUnlockAudio();
            onCmd(b);
          }}
          onOpenLibraryForDeck={onOpenLibraryForDeck}
        />
      </div>

      {/* Compact Live Crate / Up Next Drawer */}
      <div className="studio-panel rounded-2xl p-3.5 flex flex-col gap-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ListMusic className="w-4 h-4 text-amber-400" />
            <span className="text-xs font-extrabold tracking-widest uppercase text-slate-200">
              Live Crate / Up Next ({crate.length})
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={onAddFilesClick}
              className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-200 text-xs font-bold"
            >
              <Plus className="w-3.5 h-3.5" /> Add Audio Files
            </button>
            <button
              onClick={smartOrder}
              disabled={crate.length < 3}
              className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-purple-500/15 hover:bg-purple-500/25 border border-purple-500/30 text-purple-200 text-xs font-bold disabled:opacity-35"
              title="Reorder queue for smoothest BPM, Camelot key, and energy progression"
            >
              <ArrowUpDown className="w-3.5 h-3.5" /> Smart Harmonic Order
            </button>
            {crate.length > 0 && (
              <button
                onClick={() => api.clearQueue()}
                className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/5 hover:bg-rose-500/20 text-slate-400 hover:text-rose-300 text-xs font-semibold"
              >
                <Trash2 className="w-3 h-3" /> Clear
              </button>
            )}
          </div>
        </div>

        {crate.length === 0 ? (
          <div className="text-center py-4 text-xs text-slate-500 border border-dashed border-white/10 rounded-xl">
            Queue is empty. Drop MP3 / FLAC / OGG / WAV files anywhere, add tracks in Library, or click{' '}
            <strong className="text-amber-300">START AI DJ SET</strong> to auto-fill from your library.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-1.5 max-h-[190px] overflow-y-auto pr-1">
            {crate.slice(0, 24).map((item, idx) => (
              <div
                key={`${item.id || item.title}-${idx}`}
                className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-white/[0.03] hover:bg-white/[0.07] border border-white/5 group"
              >
                <span className="text-[10px] font-mono text-slate-500 w-4">{idx + 1}</span>
                <div className="flex-1 min-w-0">
                  <div className="text-xs font-semibold text-white truncate">{item.title}</div>
                  <div className="text-[10px] text-slate-400 truncate flex items-center gap-1.5">
                    <span>{item.artist || 'Local Track'}</span>
                    {item.bpm && <span className="text-slate-300 font-mono">{item.bpm} BPM</span>}
                    {item.camelot && <span className="text-amber-300 font-bold">{item.camelot}</span>}
                  </div>
                </div>
                <div className="flex items-center gap-1 opacity-75 group-hover:opacity-100">
                  <button
                    onClick={() => onCmd({ op: 'load', deck: 'A', index: idx })}
                    className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 hover:bg-amber-500/35 text-[10px] font-black"
                    title="Load into Deck A"
                  >
                    A
                  </button>
                  <button
                    onClick={() => onCmd({ op: 'load', deck: 'B', index: idx })}
                    className="px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-300 hover:bg-cyan-500/35 text-[10px] font-black"
                    title="Load into Deck B"
                  >
                    B
                  </button>
                  <button
                    onClick={() => api.removeFromQueue(idx)}
                    className="p-1 text-slate-500 hover:text-rose-400"
                    title="Remove from queue"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
