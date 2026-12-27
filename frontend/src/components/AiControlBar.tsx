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
  Sparkles,
  Wand2,
} from 'lucide-react';
import type { BoothState } from '../api/types';

interface AiControlBarProps {
  state: BoothState;
  proMode: boolean;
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

export const AiControlBar: React.FC<AiControlBarProps> = ({ state, proMode, onCmd, onUnlockAudio }) => {
  const { auto, paused } = state;
  const anyPlaying = state.decks.A.playing || state.decks.B.playing;

  const trigger = (body: Record<string, unknown>) => {
    onUnlockAudio();
    onCmd(body);
  };

  return (
    <div className="studio-panel rounded-2xl p-3 flex flex-col gap-2.5">
      {/* Row 1: Primary Set Controls + Mode + Vibe */}
      <div className="flex flex-wrap items-center gap-2">
        {/* Big Start / Pause AI Set Button */}
        {!anyPlaying && !paused ? (
          <button
            onClick={() => trigger({ op: 'start_set', mode: auto.mode })}
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-rose-500 text-slate-950 font-black text-xs tracking-wider shadow-[0_0_24px_rgba(255,138,28,0.45)] hover:brightness-110 active:scale-95 transition"
          >
            <Play className="w-4 h-4 fill-current" />
            START AI DJ SET
          </button>
        ) : (
          <button
            onClick={() => trigger({ op: paused ? 'resume' : 'pause' })}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl font-black text-xs tracking-wider transition active:scale-95 ${
              paused
                ? 'bg-emerald-500 text-slate-950 shadow-[0_0_20px_rgba(47,224,122,0.45)]'
                : 'bg-white/10 text-white hover:bg-white/15 border border-white/10'
            }`}
          >
            {paused ? <Play className="w-4 h-4 fill-current" /> : <Pause className="w-4 h-4" />}
            {paused ? 'RESUME SET' : 'PAUSE SET'}
          </button>
        )}

        <button
          onClick={() => trigger({ op: 'skip' })}
          disabled={!anyPlaying}
          className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/35 text-cyan-200 font-bold text-xs tracking-wide transition active:scale-95 disabled:opacity-35"
          title="Perform a live beat-matched transition into the next song right now"
        >
          <FastForward className="w-3.5 h-3.5" />
          MIX NOW
        </button>

        {/* Mode Switch */}
        <div className="flex items-center bg-[#080a0f] border border-white/10 rounded-xl p-0.5">
          {[
            { id: 'hands', label: 'Manual', active: !auto.on },
            { id: 'auto', label: 'Auto DJ', active: auto.on && auto.mode === 'auto' },
            { id: 'real', label: 'Real DJ AI', active: auto.on && auto.mode === 'real' },
          ].map((m) => (
            <button
              key={m.id}
              onClick={() => {
                if (m.id === 'hands') trigger({ op: 'auto', on: false });
                else trigger({ op: 'auto', on: true, mode: m.id });
              }}
              className={`px-3 py-1.5 rounded-lg text-[11px] font-extrabold tracking-wide transition ${
                m.active
                  ? m.id === 'real'
                    ? 'bg-gradient-to-r from-rose-500 to-amber-500 text-white shadow'
                    : 'bg-white/15 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        {/* Vibe Selector */}
        {auto.mode === 'real' && (
          <div className="flex items-center bg-[#080a0f] border border-white/10 rounded-xl p-0.5">
            {(['chill', 'club', 'hype'] as const).map((v) => (
              <button
                key={v}
                onClick={() => trigger({ op: 'auto', vibe: v })}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-extrabold uppercase tracking-wider transition ${
                  auto.vibe === v
                    ? v === 'chill'
                      ? 'bg-blue-500 text-white'
                      : v === 'club'
                        ? 'bg-amber-500 text-slate-950'
                        : 'bg-rose-500 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {v}
              </button>
            ))}
          </div>
        )}

        {/* Style Selector */}
        <div className="flex items-center gap-1.5 ml-auto">
          <Wand2 className="w-3.5 h-3.5 text-slate-400 hidden sm:block" />
          <select
            value={auto.style}
            onChange={(e) => trigger({ op: 'auto', style: e.target.value })}
            className="bg-[#090c12] border border-white/10 rounded-xl px-2.5 py-1.5 text-xs font-semibold text-slate-200"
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
      <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-white/5">
        <button
          onClick={() => trigger({ op: 'auto', ai: !auto.ai })}
          className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${
            auto.ai
              ? 'bg-purple-500/20 text-purple-200 border-purple-400/40'
              : 'bg-white/5 text-slate-400 border-white/10'
          }`}
          title="Use DJ Brain (CLAP sound similarity, song structure sections, plans)"
        >
          <Brain className="w-3 h-3" /> AI Brain
        </button>

        <button
          onClick={() => trigger({ op: 'auto', lyrics: !auto.lyrics })}
          className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${
            auto.lyrics
              ? 'bg-pink-500/20 text-pink-200 border-pink-400/40'
              : 'bg-white/5 text-slate-400 border-white/10'
          }`}
          title="Follow Lyrics: Real DJ times transitions & loops around sung lines so vocals are never cut mid-word"
        >
          <Mic2 className="w-3 h-3" /> Follow Lyrics
        </button>

        <button
          onClick={() => trigger({ op: 'stems', on: !state.stems.on })}
          disabled={!state.stems.available}
          className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition disabled:opacity-35 ${
            state.stems.on && state.stems.available
              ? 'bg-amber-500/20 text-amber-200 border-amber-400/40'
              : 'bg-white/5 text-slate-400 border-white/10'
          }`}
          title="Enable live stem-based transitions (Stem Swap, Mashup, Acapella, Drum Bridge)"
        >
          <Sparkles className="w-3 h-3" /> Stems
        </button>

        <button
          onClick={() => trigger({ op: 'auto', autoplay: !auto.autoplay })}
          className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${
            auto.autoplay
              ? 'bg-emerald-500/15 text-emerald-300 border-emerald-400/35'
              : 'bg-white/5 text-slate-400 border-white/10'
          }`}
          title="Autoplay: automatically refill the queue from your local library"
        >
          <Radio className="w-3 h-3" /> Autoplay
        </button>

        {proMode && (
          <>
            <button
              onClick={() => trigger({ op: 'auto', spin: !auto.spin })}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${
                auto.spin
                  ? 'bg-cyan-500/15 text-cyan-200 border-cyan-400/35'
                  : 'bg-white/5 text-slate-400 border-white/10'
              }`}
              title="Vinyl Stop & Start: pause/resume spins like a Technics turntable"
            >
              <Disc3 className="w-3 h-3" /> Vinyl Spin
            </button>

            <button
              onClick={() => trigger({ op: 'auto', three: !auto.three })}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${
                auto.three
                  ? 'bg-rose-500/20 text-rose-200 border-rose-400/40'
                  : 'bg-white/5 text-slate-400 border-white/10'
              }`}
              title="3-Song Mode: layer a 3rd track's vocal over a transition"
            >
              <Layers className="w-3 h-3" /> 3-Deck Layer
            </button>
          </>
        )}

        <div className="h-4 w-px bg-white/10 mx-1 hidden md:block" />

        {/* Mood Stations */}
        <div className="flex items-center gap-1 overflow-x-auto py-0.5">
          <button
            onClick={() => trigger({ op: 'auto', station: null })}
            className={`px-2 py-1 rounded-full text-[11px] font-bold whitespace-nowrap transition ${
              !auto.station
                ? 'bg-white text-slate-950'
                : 'bg-white/5 text-slate-400 hover:text-white'
            }`}
          >
            Any Mood
          </button>
          {(auto.stations || []).map((st) => (
            <button
              key={st.id}
              onClick={() => trigger({ op: 'auto', station: st.id })}
              className={`px-2 py-1 rounded-full text-[11px] font-bold whitespace-nowrap transition ${
                auto.station === st.id
                  ? 'bg-amber-400 text-slate-950 shadow'
                  : 'bg-white/5 text-slate-300 hover:bg-white/10'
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
