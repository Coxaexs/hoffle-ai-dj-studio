import React, { useCallback } from 'react';
import { ArrowUpDown, Database, FolderOpen, ListMusic, Plus, Sparkles, Trash2 } from 'lucide-react';
import { api, formatClock } from '../api/client';
import type { BoothState, WaveData } from '../api/types';
import { AheadView } from '../components/AheadView';
import { AiControlBar } from '../components/AiControlBar';
import { ClubVisualizer } from '../components/ClubVisualizer';
import { DeckPanel } from '../components/DeckPanel';
import { HandsPanel } from '../components/HandsPanel';
import { LyricsTicker } from '../components/LyricsTicker';
import { MixerPanel } from '../components/MixerPanel';
import { PartStrip } from '../components/PartStrip';
import { WaveformCanvas } from '../components/WaveformCanvas';
import { UI_COPY, type UiLang } from '../i18n';
import { SHARED } from '../lib/where';

interface BoothViewProps {
  state: BoothState;
  waves: { A: WaveData | null; B: WaveData | null };
  proMode: boolean;
  lang: UiLang;
  onCmd: (body: Record<string, unknown>) => Promise<void> | void;
  onUnlockAudio: () => void;
  onOpenLibraryForDeck: (deck: 'A' | 'B') => void;
  onOpenRepos: () => void;
  onAddFilesClick: () => void;
  onNotice: (msg: string) => void;
}

export const BoothView: React.FC<BoothViewProps> = ({
  state,
  waves,
  proMode,
  lang,
  onCmd,
  onUnlockAudio,
  onOpenLibraryForDeck,
  onOpenRepos,
  onAddFilesClick,
  onNotice,
}) => {
  const { decks, mixer, transition, crate, auto } = state;
  const masterName = mixer.master_deck || (decks.A.playing ? 'A' : decks.B.playing ? 'B' : 'A');
  const activeDeck = decks[masterName];
  const anyPlaying = decks.A.playing || decks.B.playing;
  const nothingLoaded = !decks.A.loaded && !decks.B.loaded && crate.length === 0;
  const t = UI_COPY[lang].booth;
  const showAhead = !!state.ahead && auto.on && auto.mode === 'real' && decks[state.ahead.out].loaded;

  const playPart = (deck: 'A' | 'B', index: number, atEnd: boolean) => {
    onUnlockAudio();
    onCmd({ op: 'part', deck, index, when: atEnd ? 'end' : 'bar' });
  };

  const doByHand = useCallback(
    (body: Record<string, unknown>) => {
      onUnlockAudio();
      return onCmd({ op: 'hands', ...body });
    },
    [onCmd, onUnlockAudio],
  );

  const smartOrder = async () => {
    try {
      await api.smartOrderQueue();
      onNotice('Queue reordered harmonically by BPM, Camelot key, and energy arc');
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Reorder failed');
    }
  };

  return (
    <div className="flex flex-col gap-3.5 max-w-[1620px] mx-auto w-full">
      {/* Welcoming First-Run Onboarding Card when empty */}
      {nothingLoaded && !SHARED && (
        <div className="studio-panel rounded-2xl p-5 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 border-[var(--violet)]/30">
          <div className="space-y-1 max-w-2xl">
            <h1 className="font-display text-xl font-semibold text-[var(--ink)]">{t.emptyTitle}</h1>
            <p className="text-sm text-[var(--ink-2)] leading-relaxed">{t.emptyBody}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              onClick={onAddFilesClick}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--violet-fill)] hover:bg-[var(--violet-hover)] text-white text-xs font-bold shadow-sm"
            >
              <Plus className="w-3.5 h-3.5" /> {t.addFiles}
            </button>
            <button
              onClick={() => onOpenLibraryForDeck('A')}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--panel)] hover:bg-[var(--surface-2)] border border-[var(--line-strong)] text-[var(--ink)] text-xs font-semibold"
            >
              <FolderOpen className="w-3.5 h-3.5 text-[var(--coral)]" /> {t.openLibrary}
            </button>
            <button
              onClick={onOpenRepos}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--panel)] hover:bg-[var(--surface-2)] border border-[var(--line-strong)] text-[var(--ink)] text-xs font-semibold"
            >
              <Database className="w-3.5 h-3.5 text-[var(--violet)]" /> {t.connectRepo}
            </button>
          </div>
        </div>
      )}

      {/* Master Studio Screen: Club Visualizer + Dual RGB Waveforms + Transition Ribbon + Synced Lyrics */}
      {showAhead && (
        <div className="hoffle-screen rounded-2xl p-2.5 text-[#e8e3f5]">
          <AheadView
            state={state}
            waves={waves}
            lang={lang}
            onAsk={(what) => {
              onUnlockAudio();
              onCmd({ op: 'ahead', what });
            }}
            onNext={(id) => doByHand({ do: 'next', id })}
          />
        </div>
      )}

      {(activeDeck.loaded || (state.hands?.pads.length ?? 0) > 0) && (
        <HandsPanel state={state} lang={lang} onDo={doByHand} onNotice={onNotice} />
      )}

      <div className="hoffle-screen rounded-2xl p-2.5 flex flex-col gap-2 text-[#e8e3f5]">
        <ClubVisualizer lights={state.lights} active={anyPlaying && !state.paused} />

        {/* Dual Stacked Waveforms */}
        <div className="rounded-xl overflow-hidden border border-white/10 bg-[#08060e]">
          {/* Deck A Strip (Warm Coral accent) */}
          <div className="flex items-center justify-between px-3 py-1.5 bg-gradient-to-r from-[#f59e6e]/15 to-transparent border-b border-white/5 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-black text-[#f59e6e]">A</span>
              <span className="font-semibold text-white truncate">{decks.A.title || 'Empty Deck'}</span>
              {decks.A.artist && <span className="text-[#9d95bc] truncate hidden sm:inline">— {decks.A.artist}</span>}
            </div>
            <div className="flex items-center gap-3 font-mono text-[11px] shrink-0">
              {decks.A.camelot && <span className="text-[#f59e6e] font-bold">{decks.A.camelot}</span>}
              <span className="text-[#e8e3f5]">
                {decks.A.bpm ? `${(decks.A.bpm * (1 + decks.A.pitch / 100)).toFixed(1)} BPM` : '—'}
              </span>
              <span className="text-[#9d95bc]">
                {formatClock(decks.A.pos)} / {formatClock(decks.A.duration)}
              </span>
            </div>
          </div>
          <WaveformCanvas
            deck={decks.A}
            wave={waves.A}
            lang={lang}
            accent="#f59e6e"
            onSeek={(sec) => onCmd({ op: 'seek', deck: 'A', value: sec })}
          />
          <PartStrip
            deck={decks.A}
            lang={lang}
            hint={UI_COPY[lang].parts.stripHint}
            onPart={(index, atEnd) => playPart('A', index, atEnd)}
          />

          {/* AI Transition Status Ribbon */}
          {(!showAhead || transition || state.loops.length > 0) && (
          <div className="flex items-center gap-3 px-3 py-1.5 bg-[#110d1b] border-y border-white/10 text-[11px]">
            <Sparkles className="w-3.5 h-3.5 text-[#a78bfa] shrink-0" />
            {transition ? (
              <>
                <span className="font-bold text-white shrink-0">
                  {transition.started ? 'Mixing:' : 'Planned:'} {transition.label} ({transition.from} → {transition.to})
                  {!transition.started && transition.starts_in_beats != null
                    ? ` in ${Math.max(0, Math.round(transition.starts_in_beats))} beats`
                    : ''}
                </span>
                <div className="flex-1 h-1.5 rounded-full bg-white/10 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-[#f59e6e] via-[#c4b5fd] to-[#a78bfa] transition-[width] duration-100"
                    style={{ width: `${Math.round((transition.progress || 0) * 100)}%` }}
                  />
                </div>
                <span className="font-mono text-[#9d95bc] shrink-0">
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
              <div className="flex-1 flex items-center justify-between gap-2 text-[#9d95bc] truncate">
                <span className="truncate">
                  {auto.on
                    ? auto.mode === 'real'
                      ? `Real DJ (${auto.vibe}) · ${
                          auto.real?.next_title ? `Next up: ${auto.real.next_title}` : 'Listening & planning next phrase…'
                        }`
                      : `Auto DJ (${auto.style}) · Ready for phrase-aligned transition`
                    : 'Manual Mode · Full hands-on control over both decks'}
                </span>
                {state.loops.length > 0 && (
                  <span className="text-[#c4b5fd] font-semibold shrink-0">
                    Loop layer: {state.loops[0].part} ({state.loops[0].title})
                  </span>
                )}
              </div>
            )}
          </div>
          )}

          {/* Deck B Strip (Hoffle Lavender accent) */}
          <WaveformCanvas
            deck={decks.B}
            wave={waves.B}
            lang={lang}
            accent="#a78bfa"
            onSeek={(sec) => onCmd({ op: 'seek', deck: 'B', value: sec })}
          />
          <PartStrip
            deck={decks.B}
            lang={lang}
            hint={UI_COPY[lang].parts.stripHint}
            onPart={(index, atEnd) => playPart('B', index, atEnd)}
          />
          <div className="flex items-center justify-between px-3 py-1.5 bg-gradient-to-r from-[#a78bfa]/15 to-transparent border-t border-white/5 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-black text-[#a78bfa]">B</span>
              <span className="font-semibold text-white truncate">{decks.B.title || 'Empty Deck'}</span>
              {decks.B.artist && <span className="text-[#9d95bc] truncate hidden sm:inline">— {decks.B.artist}</span>}
            </div>
            <div className="flex items-center gap-3 font-mono text-[11px] shrink-0">
              {decks.B.camelot && <span className="text-[#c4b5fd] font-bold">{decks.B.camelot}</span>}
              <span className="text-[#e8e3f5]">
                {decks.B.bpm ? `${(decks.B.bpm * (1 + decks.B.pitch / 100)).toFixed(1)} BPM` : '—'}
              </span>
              <span className="text-[#9d95bc]">
                {formatClock(decks.B.pos)} / {formatClock(decks.B.duration)}
              </span>
            </div>
          </div>
        </div>

        {/* Live Synced Word-by-Word Lyrics Ticker */}
        <LyricsTicker deck={activeDeck} onNotice={onNotice} />
      </div>

      {/* AI DJ Command Bar */}
      <AiControlBar state={state} proMode={proMode} lang={lang} onCmd={onCmd} onUnlockAudio={onUnlockAudio} />

      {/* Main Console Grid: Deck A | Center Mixer | Deck B */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(310px,370px)_minmax(0,1fr)] gap-3.5 items-start">
        <DeckPanel
          deck={decks.A}
          isMaster={masterName === 'A'}
          lang={lang}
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
          lang={lang}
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
      <div className="studio-panel rounded-2xl p-4 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ListMusic className="w-4 h-4 text-[var(--violet)]" />
            <span className="font-display text-sm font-semibold text-[var(--ink)]">
              {t.crateTitle} <span className="text-[var(--muted)] font-mono text-xs">({crate.length})</span>
            </span>
          </div>
          <div className="flex items-center gap-2">
            {!SHARED && (
            <button
              onClick={onAddFilesClick}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[var(--coral-soft)] hover:brightness-110 border border-[var(--coral)]/30 text-[var(--coral)] text-xs font-bold"
            >
              <Plus className="w-3.5 h-3.5" /> {t.addFiles}
            </button>
            )}
            <button
              onClick={smartOrder}
              disabled={crate.length < 3}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[var(--violet-soft)] hover:brightness-110 border border-[var(--violet)]/30 text-[var(--violet)] text-xs font-bold disabled:opacity-35"
              title="Reorder queue for smoothest BPM, Camelot key, and energy progression"
            >
              <ArrowUpDown className="w-3.5 h-3.5" /> {t.smartOrder}
            </button>
            {crate.length > 0 && !SHARED && (
              <button
                onClick={() => api.clearQueue()}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[var(--panel)] hover:bg-rose-500/15 text-[var(--muted)] hover:text-[var(--rose)] text-xs font-semibold"
              >
                <Trash2 className="w-3 h-3" /> {t.clear}
              </button>
            )}
          </div>
        </div>

        {crate.length === 0 ? (
          <div className="text-center py-4 text-xs text-[var(--muted)] border border-dashed border-[var(--line-strong)] rounded-xl">
            Queue is empty. Drop MP3 / FLAC / OGG / WAV files anywhere, add tracks in Library, or press{' '}
            <strong className="text-[var(--violet)]">{t.startSet}</strong> to auto-fill from your library.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2 max-h-[190px] overflow-y-auto pr-1">
            {crate.slice(0, 24).map((item, idx) => (
              <div
                key={`${item.id || item.title}-${idx}`}
                className="flex items-center gap-2.5 px-3 py-2 rounded-xl hoffle-subcard hover:border-[var(--violet)]/40 group"
              >
                <span className="text-[10px] font-mono text-[var(--muted)] w-4">{idx + 1}</span>
                <div className="flex-1 min-w-0">
                  <div className="text-xs font-semibold text-[var(--ink)] truncate">{item.title}</div>
                  <div className="text-[10px] text-[var(--muted)] truncate flex items-center gap-1.5">
                    <span>{item.artist || 'Local Track'}</span>
                    {item.bpm && <span className="text-[var(--ink-2)] font-mono">{item.bpm} BPM</span>}
                    {item.camelot && <span className="text-[var(--coral)] font-bold">{item.camelot}</span>}
                  </div>
                </div>
                <div className="flex items-center gap-1 opacity-80 group-hover:opacity-100">
                  <button
                    onClick={() => onCmd({ op: 'load', deck: 'A', index: idx })}
                    className="px-1.5 py-0.5 rounded-md bg-[var(--coral-soft)] text-[var(--coral)] text-[10px] font-black"
                    title="Load into Deck A"
                  >
                    A
                  </button>
                  <button
                    onClick={() => onCmd({ op: 'load', deck: 'B', index: idx })}
                    className="px-1.5 py-0.5 rounded-md bg-[var(--violet-soft)] text-[var(--violet)] text-[10px] font-black"
                    title="Load into Deck B"
                  >
                    B
                  </button>
                  <button
                    onClick={() => api.removeFromQueue(idx)}
                    className="p-1 text-[var(--muted)] hover:text-[var(--rose)]"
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
