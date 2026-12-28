import React from 'react';
import {
  Brain,
  Disc3,
  FastForward,
  Layers,
  Mic2,
  Pause,
  Play,
  Radio,
  Scissors,
  Sparkles,
  Wand2,
} from 'lucide-react';
import type { BoothState } from '../api/types';
import { UI_COPY, type UiLang } from '../i18n';

interface AiControlBarProps {
  state: BoothState;
  proMode: boolean;
  lang: UiLang;
  onCmd: (body: Record<string, unknown>) => void;
  onUnlockAudio: () => void;
}

const STYLES: Array<{ id: string; label: string }> = [
  { id: 'auto', label: 'Auto Pick' },
  { id: 'stem_swap', label: 'Stem Swap' },
  { id: 'mashup', label: 'Mashup' },
  { id: 'acapella', label: 'Acapella Over' },
  { id: 'drum_bridge', label: 'Drum Bridge' },
  { id: 'guitar_ride', label: 'Guitar Ride' },
  { id: 'blend', label: 'Blend + Bass Swap' },
  { id: 'filter', label: 'Filter Sweep' },
  { id: 'echo', label: 'Echo Out' },
  { id: 'loop_roll', label: 'Loop Roll Drop' },
  { id: 'spinback', label: 'Spinback' },
  { id: 'brake', label: 'Vinyl Brake' },
  { id: 'cut', label: 'Cut on the One' },
];

export const AiControlBar: React.FC<AiControlBarProps> = ({ state, proMode, lang, onCmd, onUnlockAudio }) => {
  const { auto, paused } = state;
  const anyPlaying = state.decks.A.playing || state.decks.B.playing;
  const t = UI_COPY[lang].booth;
  const planShown = !!state.ahead && auto.on && auto.mode === 'real'; // AheadView has the same button

  // What Real DJ has prepared inside the songs on the decks, e.g. "Deck A: a breath 1:04".
  const prepared = Object.entries(auto.real?.moves ?? {})
    .map(([deck, moves]) => {
      const list = moves.map((m) => `${m.name} ${Math.floor(m.at / 60)}:${String(Math.floor(m.at % 60)).padStart(2, '0')}`);
      return `Deck ${deck}: ${list.join(', ') || t.songMovesNone}`;
    })
    .join(' · ');
  const movesTitle = prepared ? `${t.songMovesHint}\n${prepared}` : t.songMovesHint;

  const trigger = (body: Record<string, unknown>) => {
    onUnlockAudio();
    onCmd(body);
  };

  return (
    <div className="studio-panel rounded-2xl p-3.5 flex flex-col gap-2.5">
      {/* Row 1: Primary Set Controls + Mode + Vibe */}
      <div className="flex flex-wrap items-center gap-2">
        {!anyPlaying && !paused ? (
          <button
            onClick={() => trigger({ op: 'start_set', mode: auto.mode })}
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-[#7c5cbf] to-[#6a4ddb] hover:brightness-110 text-white font-bold text-xs tracking-wide shadow-[0_6px_22px_rgba(106,77,219,0.45)] active:scale-95"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            {t.startSet}
          </button>
        ) : (
          <button
            onClick={() => trigger({ op: paused ? 'resume' : 'pause' })}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl font-bold text-xs tracking-wide active:scale-95 ${
              paused
                ? 'bg-[var(--mint)] text-[#0f0d18] shadow-[0_4px_18px_rgba(74,222,128,0.4)]'
                : 'bg-[var(--panel)] text-[var(--ink)] hover:bg-[var(--surface-2)] border border-[var(--line-strong)]'
            }`}
          >
            {paused ? <Play className="w-3.5 h-3.5 fill-current" /> : <Pause className="w-3.5 h-3.5" />}
            {paused ? t.resumeSet : t.pauseSet}
          </button>
        )}

        {!planShown && (
        <button
          onClick={() => trigger({ op: 'skip' })}
          disabled={!anyPlaying}
          className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--coral-soft)] hover:brightness-110 border border-[var(--coral)]/40 text-[var(--coral)] font-bold text-xs active:scale-95 disabled:opacity-35"
          title="Perform a live beat-matched transition into the next song right now (M)"
        >
          <FastForward className="w-3.5 h-3.5" />
          {t.mixNow}
        </button>
        )}

        {/* Mode Switch */}
        <div className="flex items-center bg-[var(--rail-bg)]/80 border border-[var(--line)] rounded-xl p-0.5">
          {[
            { id: 'hands', label: t.manual, active: !auto.on },
            { id: 'auto', label: t.autoDj, active: auto.on && auto.mode === 'auto' },
            { id: 'real', label: t.realDj, active: auto.on && auto.mode === 'real' },
          ].map((m) => (
            <button
              key={m.id}
              onClick={() => {
                if (m.id === 'hands') trigger({ op: 'auto', on: false });
                else trigger({ op: 'auto', on: true, mode: m.id });
              }}
              className={`px-3 py-1.5 rounded-lg text-[11px] font-bold ${
                m.active
                  ? m.id === 'real'
                    ? 'bg-gradient-to-r from-[#7c5cbf] to-[#f59e6e] text-white shadow'
                    : 'bg-[var(--surface)] text-[var(--ink)] shadow-sm'
                  : 'text-[var(--muted)] hover:text-[var(--ink)]'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        {/* Vibe Selector */}
        {auto.mode === 'real' && (
          <div className="flex items-center bg-[var(--rail-bg)]/80 border border-[var(--line)] rounded-xl p-0.5">
            {(['chill', 'club', 'hype'] as const).map((v) => (
              <button
                key={v}
                onClick={() => trigger({ op: 'auto', vibe: v })}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold capitalize ${
                  auto.vibe === v
                    ? v === 'chill'
                      ? 'bg-indigo-500 text-white'
                      : v === 'club'
                        ? 'bg-[var(--coral)] text-[#16131f]'
                        : 'bg-rose-500 text-white'
                    : 'text-[var(--muted)] hover:text-[var(--ink)]'
                }`}
              >
                {v}
              </button>
            ))}
          </div>
        )}

        {/* Style Selector */}
        <div className="flex items-center gap-1.5 ml-auto">
          <Wand2 className="w-3.5 h-3.5 text-[var(--muted)] hidden sm:block" />
          <select
            value={auto.style}
            onChange={(e) => trigger({ op: 'auto', style: e.target.value })}
            className="bg-[var(--panel)] border border-[var(--line-strong)] rounded-xl px-2.5 py-1.5 text-xs font-semibold text-[var(--ink)]"
            title="Preferred transition style"
          >
            {STYLES.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Row 2: Smart Toggles + Mood Stations */}
      <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-[var(--line)]">
        <button
          onClick={() => trigger({ op: 'auto', ai: !auto.ai })}
          className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border ${
            auto.ai
              ? 'bg-[var(--violet-soft)] text-[var(--violet)] border-[var(--violet)]/40'
              : 'bg-[var(--panel)] text-[var(--muted)] border-[var(--line)]'
          }`}
          title="Use DJ Brain (CLAP sound similarity, song structure sections, plans)"
        >
          <Brain className="w-3 h-3" /> AI Brain
        </button>

        <button
          onClick={() => trigger({ op: 'auto', lyrics: !auto.lyrics })}
          className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border ${
            auto.lyrics
              ? 'bg-pink-500/15 text-pink-300 border-pink-400/40'
              : 'bg-[var(--panel)] text-[var(--muted)] border-[var(--line)]'
          }`}
          title="Follow Lyrics: Real DJ times transitions & loops around sung lines so vocals are never cut mid-word"
        >
          <Mic2 className="w-3 h-3" /> Follow Lyrics
        </button>

        <button
          onClick={() => trigger({ op: 'auto', moves: auto.moves === false })}
          disabled={!state.stems.available}
          className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border disabled:opacity-35 ${
            auto.moves !== false && state.stems.available
              ? 'bg-[var(--violet-soft)] text-[var(--violet)] border-[var(--violet)]/40'
              : 'bg-[var(--panel)] text-[var(--muted)] border-[var(--line)]'
          }`}
          title={movesTitle}
        >
          <Scissors className="w-3 h-3" /> {t.songMoves}
        </button>

        <button
          onClick={() => trigger({ op: 'stems', on: !state.stems.on })}
          disabled={!state.stems.available}
          className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border disabled:opacity-35 ${
            state.stems.on && state.stems.available
              ? 'bg-[var(--coral-soft)] text-[var(--coral)] border-[var(--coral)]/40'
              : 'bg-[var(--panel)] text-[var(--muted)] border-[var(--line)]'
          }`}
          title="Enable live stem-based transitions (Stem Swap, Mashup, Acapella, Drum Bridge)"
        >
          <Sparkles className="w-3 h-3" /> Stems
        </button>

        <button
          onClick={() => trigger({ op: 'auto', autoplay: !auto.autoplay })}
          className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border ${
            auto.autoplay
              ? 'bg-emerald-500/15 text-[var(--mint)] border-emerald-500/35'
              : 'bg-[var(--panel)] text-[var(--muted)] border-[var(--line)]'
          }`}
          title="Autoplay: automatically refill the queue from your local library"
        >
          <Radio className="w-3 h-3" /> Autoplay
        </button>

        {proMode && (
          <>
            <button
              onClick={() => trigger({ op: 'auto', spin: !auto.spin })}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border ${
                auto.spin
                  ? 'bg-[var(--violet-soft)] text-[var(--violet)] border-[var(--violet)]/35'
                  : 'bg-[var(--panel)] text-[var(--muted)] border-[var(--line)]'
              }`}
              title="Vinyl Stop & Start: pause/resume spins like a Technics turntable"
            >
              <Disc3 className="w-3 h-3" /> Vinyl Spin
            </button>

            <button
              onClick={() => trigger({ op: 'auto', three: !auto.three })}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border ${
                auto.three
                  ? 'bg-rose-500/15 text-[var(--rose)] border-rose-400/40'
                  : 'bg-[var(--panel)] text-[var(--muted)] border-[var(--line)]'
              }`}
              title="3-Song Mode: layer a 3rd track's vocal over a transition"
            >
              <Layers className="w-3 h-3" /> 3-Deck Layer
            </button>
          </>
        )}

        <div className="h-4 w-px bg-[var(--line)] mx-1 hidden md:block" />

        {/* Mood Stations */}
        <div className="flex items-center gap-1 overflow-x-auto py-0.5">
          <button
            onClick={() => trigger({ op: 'auto', station: null })}
            className={`px-2.5 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap ${
              !auto.station
                ? 'bg-[var(--violet-fill)] text-white shadow-sm'
                : 'bg-[var(--panel)] text-[var(--muted)] hover:text-[var(--ink)]'
            }`}
          >
            {t.anyMood}
          </button>
          {(auto.stations || []).map((st) => (
            <button
              key={st.id}
              onClick={() => trigger({ op: 'auto', station: st.id })}
              className={`px-2.5 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap ${
                auto.station === st.id
                  ? 'bg-[var(--coral)] text-[#16131f] shadow-sm font-bold'
                  : 'bg-[var(--panel)] text-[var(--ink-2)] hover:bg-[var(--surface-2)]'
              }`}
              title={`${st.label} mood station (${st.songs} brain tracks)`}
            >
              {st.emoji} {st.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
