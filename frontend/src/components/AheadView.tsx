import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { Ahead, AheadWish, BoothState, DeckState, WaveData } from '../api/types';
import { HANDS_COPY } from '../handsCopy';
import { UI_COPY, type UiLang } from '../i18n';
import { barsUntil, howItChanges, moveName } from '../lib/ahead';
import { partAt, partTitle, screenColor } from '../lib/parts';

interface AheadViewProps {
  state: BoothState;
  waves: { A: WaveData | null; B: WaveData | null };
  lang: UiLang;
  onAsk: (what: AheadWish) => void;
  onNext: (id: string) => void;
}

/** A stretch of a song on the shared clock (the playing song's seconds): from `at`, song second `from` until `to`. */
interface Piece {
  at: number;
  from: number;
  to: number;
  rate: number;
  dim: boolean;
}

const HEIGHT = 176;
const LANE = 52; // height of one song's wave
const NAMES = 20; // room for the part names above the upper and below the lower song
const HEAD = 0.14; // where "now" stands, from the left
const STEP = 3;

function loudness(wave: WaveData | null): { values: Float32Array; rate: number } | null {
  if (!wave?.low || !wave.mid || !wave.high) return null;
  try {
    const bands = [wave.low, wave.mid, wave.high].map((b) => atob(b));
    const values = new Float32Array(bands[0].length);
    for (let i = 0; i < values.length; i++) {
      values[i] = (bands[0].charCodeAt(i) + bands[1].charCodeAt(i) + bands[2].charCodeAt(i)) / 765;
    }
    const sorted = Float32Array.from(values).sort();
    const top = sorted[Math.floor(sorted.length * 0.98)] || 1;
    for (let i = 0; i < values.length; i++) values[i] = Math.min(1, values[i] / top);
    return { values, rate: wave.rate || 20 };
  } catch {
    return null;
  }
}

/** What will be heard of each song, and when. A jump that is waiting cuts the playing song in two. */
function pieces(ahead: Ahead, out: DeckState, into: DeckState | null) {
  const leap = out.leap && out.parts?.[out.leap.part] ? out.leap : null;
  const shift = leap ? leap.at - out.parts![leap.part].at : 0; // later than the song's own seconds, once it has jumped
  const leaves = ahead.leaves === undefined ? out.duration : Math.min(ahead.leaves, out.duration);
  const playing: Piece[] = [];
  if (leap) playing.push({ at: 0, from: 0, to: leap.at, rate: 1, dim: false });
  const from = leap ? out.parts![leap.part].at : 0;
  playing.push({ at: from + shift, from, to: Math.max(from, leaves), rate: 1, dim: false });
  playing.push({ at: leaves + shift, from: leaves, to: out.duration, rate: 1, dim: true });
  const coming: Piece[] = [];
  if (into && ahead.in_start !== undefined && ahead.in_at !== undefined) {
    const rate = ahead.rate || 1;
    const first = ahead.started ? Math.max(0, ahead.in_at - (ahead.in_start - (ahead.start ?? 0)) * rate) : ahead.in_at;
    coming.push({ at: ahead.in_start + shift - (ahead.in_at - first) / rate, from: first, to: into.duration, rate, dim: false });
  }
  return { playing, coming, shift };
}

/** The playing song and the next one on one time line, with a frame where the DJ will change from one to the other. */
export const AheadView: React.FC<AheadViewProps> = ({ state, waves, lang, onAsk, onNext }) => {
  const t = UI_COPY[lang].ahead;
  const h = HANDS_COPY[lang];
  const [chosen, setChosen] = useState<string | null>(null);
  const ahead = state.ahead!;
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const eased = useRef<{ song: string; span: number; start: number; end: number } | null>(null);
  const loud = { A: useMemo(() => loudness(waves.A), [waves.A]), B: useMemo(() => loudness(waves.B), [waves.B]) };
  const out = state.decks[ahead.out];
  const into = ahead.into ? state.decks[ahead.into] : null;
  const idle = state.decks[ahead.out === 'A' ? 'B' : 'A'];
  const upcoming = into?.title || idle.loading || null;

  // One plain sentence about what comes next
  const leapPart = out.leap ? out.parts?.[out.leap.part] : undefined;
  const how = ahead.move ? howItChanges(ahead.move, lang) : '';
  let sentence: string;
  if (ahead.started && into) sentence = t.changing(into.title || '', how);
  else if (leapPart) sentence = t.jumping(partTitle(leapPart, lang), Math.max(1, barsUntil(out, ahead.at, out.leap!.at)), upcoming);
  else if (into && ahead.start !== undefined) sentence = t.planned(into.title || '', barsUntil(out, ahead.at, ahead.start), how);
  else sentence = upcoming ? t.choosingPlace(upcoming) : t.choosingSong;

  const touches = state.auto.real?.moves ?? {};
  const touch = !ahead.started ? touches[ahead.out]?.find((m) => m.at > ahead.at && m.at < (ahead.start ?? out.duration)) : undefined;

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth || 600;
    if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(HEIGHT * dpr)) {
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(HEIGHT * dpr);
    }
    const { playing, coming, shift } = pieces(ahead, out, into);

    // Always wide enough to see the change; it glides when the plan moves.
    const planned = ahead.start !== undefined && ahead.end !== undefined;
    const goal = {
      song: `${ahead.out}${out.title}`,
      start: planned ? ahead.start! + shift : 0,
      end: planned ? ahead.end! + shift : 0,
      span: Math.max(70, planned ? (ahead.end! + shift + 26 - ahead.at) / (1 - HEAD) : Math.min(160, out.duration)),
    };
    const was = eased.current;
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const glide = (a: number, b: number) => (calm || Math.abs(a - b) < 0.05 ? b : a + (b - a) * 0.2);
    const now =
      was && was.song === goal.song
        ? {
            song: goal.song,
            span: glide(was.span, goal.span),
            start: was.start && goal.start ? glide(was.start, goal.start) : goal.start,
            end: was.end && goal.end ? glide(was.end, goal.end) : goal.end,
          }
        : goal;
    eased.current = now;

    const left = ahead.at - now.span * HEAD;
    const x = (clock: number) => ((clock - left) / now.span) * w;
    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, w, HEIGHT);

    const lane = (deck: DeckState, list: Piece[]) => {
      const upper = deck.name === 'A';
      const mid = upper ? NAMES + LANE / 2 : HEIGHT - NAMES - LANE / 2;
      const wave = loud[deck.name as 'A' | 'B'];
      const parts = deck.parts ?? [];
      list.forEach((piece) => {
        const x0 = Math.max(0, x(piece.at));
        const x1 = Math.min(w, x(piece.at + (piece.to - piece.from) / piece.rate));
        if (x1 <= x0) return;
        // Bars stand still in the song, so they don't shimmer as it scrolls.
        const per = (now.span / w) * STEP * piece.rate;
        for (let i = Math.floor(piece.from / per); i * per < piece.to; i++) {
          const second = i * per;
          const px = x(piece.at + (second - piece.from) / piece.rate);
          if (px + STEP < x0) continue;
          if (px > x1) break;
          let v = 0.5;
          if (wave) {
            const a = Math.max(0, Math.floor(second * wave.rate));
            const b = Math.max(a + 1, Math.floor((second + per) * wave.rate));
            let sum = 0;
            for (let k = a; k < b; k++) sum += wave.values[k] ?? 0;
            v = sum / (b - a);
          }
          const at = partAt(parts, second + per / 2);
          ctx.globalAlpha = piece.dim ? 0.2 : px < x(ahead.at) ? 0.45 : 1;
          ctx.fillStyle = at >= 0 ? screenColor(parts[at].label) : '#9d95bc';
          const h = Math.max(2, v * v * LANE);
          ctx.fillRect(Math.max(px, x0), mid - h / 2, STEP - 1, h);
        }
        // The parts' names, kept in sight while the part is
        ctx.font = '600 12px "Instrument Sans", system-ui, sans-serif';
        parts.forEach((part) => {
          const a = Math.max(part.at, piece.from);
          const b = Math.min(part.end, piece.to);
          if (b - a < 0.5) return;
          const p0 = Math.max(x0, x(piece.at + (a - piece.from) / piece.rate));
          const p1 = Math.min(x1, x(piece.at + (b - piece.from) / piece.rate));
          const name = partTitle(part, lang);
          if (ctx.measureText(name).width + 8 > p1 - p0) return;
          ctx.globalAlpha = piece.dim ? 0.4 : 1;
          ctx.fillStyle = screenColor(part.label);
          ctx.fillText(name, p0 + 4, upper ? 14 : HEIGHT - 6);
        });
        // The DJ's own touches inside the song
        if (!piece.dim) {
          (touches[deck.name] ?? []).forEach((m) => {
            if (m.at < piece.from || m.at > piece.to) return;
            const px = x(piece.at + (m.at - piece.from) / piece.rate);
            ctx.globalAlpha = px < x(ahead.at) ? 0.4 : 1;
            ctx.fillStyle = '#ffffff';
            ctx.beginPath();
            ctx.arc(px, upper ? mid + LANE / 2 + 5 : mid - LANE / 2 - 5, 3, 0, Math.PI * 2);
            ctx.fill();
          });
        }
      });
      ctx.globalAlpha = 1;
    };
    lane(out, playing);
    if (into) lane(into, coming);
    else {
      ctx.fillStyle = '#9d95bc';
      ctx.font = '500 13px "Instrument Sans", system-ui, sans-serif';
      ctx.fillText(
        idle.loading ? t.loading : t.empty,
        x(ahead.at) + 14,
        out.name === 'A' ? HEIGHT - NAMES - LANE / 2 + 4 : NAMES + LANE / 2 + 4,
      );
    }

    // Where the song will jump
    if (out.leap && leapPart) {
      const px = x(out.leap.at);
      const y = out.name === 'A' ? NAMES : HEIGHT - NAMES - LANE;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(px - 1, y - 2, 2, LANE + 4);
    }

    // The change
    if (planned) {
      const x0 = x(now.start);
      const x1 = Math.max(x(now.end), x0 + 6);
      ctx.strokeStyle = '#ffffff';
      ctx.fillStyle = 'rgba(255,255,255,0.07)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(x0, 1, x1 - x0, HEIGHT - 2, 8);
      ctx.fill();
      ctx.stroke();
      const label = t.frame(ahead.bars ?? 1);
      ctx.font = '700 12px "Instrument Sans", system-ui, sans-serif';
      const width = ctx.measureText(label).width + 20;
      const px = Math.min(w - width - 6, Math.max(6, (x0 + x1 - width) / 2));
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.roundRect(px, HEIGHT / 2 - 11, width, 22, 11);
      ctx.fill();
      ctx.fillStyle = '#16131f';
      ctx.fillText(label, px + 10, HEIGHT / 2 + 4);
    }

    // Now
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x(ahead.at) - 1, 0, 2, HEIGHT);
    ctx.restore();
  });

  const ideas = state.hands?.ideas ?? [];
  useEffect(() => {
    if (!chosen) return;
    const timer = window.setTimeout(() => setChosen(null), 3000);
    return () => window.clearTimeout(timer);
  }, [chosen]);

  const again = ahead.again !== null ? out.parts?.[ahead.again] : undefined;
  const wishes: Array<{ id: AheadWish; label: string; hint: string }> = [
    { id: 'now', label: t.now, hint: t.nowHint },
    { id: 'end', label: t.end, hint: t.endHint },
    { id: 'stay', label: t.stay, hint: t.stayHint },
    { id: 'again', label: out.leap ? t.againOff : again && again.at > ahead.at ? t.toChorus : t.again, hint: t.againHint },
    { id: 'other', label: t.other, hint: t.otherHint },
  ];

  return (
    <section aria-label={t.title} className="flex flex-col gap-2.5 px-1.5 pt-1.5 pb-1">
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h2 className="font-display text-xl sm:text-2xl font-semibold leading-tight text-white">{out.title}</h2>
        <p className="text-[13px] sm:text-sm text-[#d6cfe8]">
          {sentence}
          {touch && !leapPart && <span className="text-[#9d95bc]"> {t.touch(moveName(touch.name, lang))}</span>}
        </p>
        {ahead.asked && !ahead.started && <span className="text-xs font-semibold text-[#f59e6e]">{t.asked}</span>}
      </div>
      <canvas ref={canvasRef} role="img" aria-label={sentence} className="block w-full rounded-xl bg-[#08060e]" style={{ height: HEIGHT }} />
      <div className="flex flex-wrap gap-2">
        {wishes.map((wish) => (
          <button
            key={wish.id}
            onClick={() => onAsk(wish.id)}
            disabled={!ahead.can.includes(wish.id)}
            title={wish.hint}
            className={`min-h-[38px] flex-auto sm:flex-none rounded-xl px-3.5 text-[13px] font-semibold active:scale-[0.98] disabled:opacity-35 disabled:pointer-events-none ${
              wish.id === 'now'
                ? 'bg-[#a78bfa] text-[#16131f] hover:brightness-110'
                : 'border border-white/20 text-[#f3f0fa] hover:border-white/45 hover:bg-white/5'
            }`}
          >
            {wish.label}
          </button>
        ))}
      </div>
      {ideas.length > 0 && (
        <div className="flex flex-col gap-1.5 border-t border-white/10 pt-2.5">
          <h3 className="text-[13px] font-semibold text-[#f3f0fa]">
            {h.ideas} <span className="font-normal text-[#9d95bc]">{h.ideasHint}</span>
          </h3>
          <ul className="idea-row">
            {ideas.map((idea) => (
              <li key={idea.id}>
                <button
                  onClick={() => {
                    setChosen(idea.id);
                    onNext(idea.id);
                  }}
                  disabled={ahead.fixed || !!idle.loading || chosen === idea.id}
                  aria-label={h.next(idea.title)}
                  title={h.next(idea.title)}
                >
                  <span className="truncate text-[13px] font-semibold text-[#f3f0fa]">{idea.title}</span>
                  {idea.artist && <span className="truncate text-[11px] text-[#b9b1d3]">{idea.artist}</span>}
                  <span className="truncate text-[11px] text-[#f5b08a]">{idea.why.map((w) => h.why[w] ?? w).join(', ')}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
};
