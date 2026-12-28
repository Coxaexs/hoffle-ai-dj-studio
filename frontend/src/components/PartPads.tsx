import React, { useState } from 'react';
import type { DeckState } from '../api/types';
import { UI_COPY, type UiLang } from '../i18n';
import { barsLeft, panelColor, partAt, partName, partTitle } from '../lib/parts';

interface PartPadsProps {
  deck: DeckState;
  lang: UiLang;
  onPart: (index: number, atEnd: boolean) => void;
}

/** One pad per part of the song. The playing one is lit and fills up as it goes by; a pressed one blinks until its bar line. */
export const PartPads: React.FC<PartPadsProps> = ({ deck, lang, onPart }) => {
  const [atEnd, setAtEnd] = useState(false);
  const t = UI_COPY[lang].parts;
  const parts = deck.parts ?? [];

  if (!parts.length) {
    return <p className="text-xs leading-relaxed text-[var(--muted)]">{t.none}</p>;
  }

  const now = partAt(parts, deck.pos);
  const playing = parts[now];
  const next = deck.leap ? parts[deck.leap.part] : parts[now + 1];
  const left = barsLeft(deck, deck.leap ? deck.leap.at : playing ? playing.end : parts[0].at);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
        <div className="text-xs text-[var(--ink-2)] tabular-nums" aria-live="off">
          {playing && (
            <span className="font-semibold" style={{ color: panelColor(playing.label) }}>
              {partTitle(playing, lang)}
            </span>
          )}
          {next && (
            <span>
              {playing ? ' · ' : ''}
              {t.bars(left)} → <span className="font-semibold text-[var(--ink)]">{partTitle(next, lang)}</span>
            </span>
          )}
        </div>
        <div className="flex items-center rounded-lg border border-[var(--line)] bg-[var(--panel)] p-0.5 text-[10px] font-semibold">
          {[false, true].map((mode) => (
            <button
              key={String(mode)}
              onClick={() => setAtEnd(mode)}
              aria-pressed={atEnd === mode}
              title={mode ? t.atEndHint : t.atBarHint}
              className={`rounded-md px-2 py-1 ${
                atEnd === mode ? 'bg-[var(--violet-soft)] text-[var(--ink)]' : 'text-[var(--muted)] hover:text-[var(--ink)]'
              }`}
            >
              {mode ? t.atEnd : t.atBar}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-[repeat(auto-fill,minmax(84px,1fr))] gap-1.5">
        {parts.map((part, i) => {
          const lit = i === now;
          const done = lit ? Math.max(0, Math.min(1, (deck.pos - part.at) / (part.end - part.at))) : i < now ? 1 : 0;
          return (
            <button
              key={part.at}
              onClick={(e) => onPart(i, e.shiftKey ? !atEnd : atEnd)}
              aria-label={partTitle(part, lang)}
              aria-current={lit || undefined}
              className={`part-pad ${lit ? 'is-playing' : ''} ${deck.leap?.part === i ? 'part-waiting' : ''}`}
              style={{ ['--part' as string]: panelColor(part.label) }}
            >
              <span className="flex items-baseline justify-between gap-1">
                <span className="truncate text-xs font-semibold">{partName(part.label, lang)}</span>
                {part.of > 1 && <span className="text-[11px] font-semibold tabular-nums text-[var(--muted)]">{part.nth}</span>}
              </span>
              <span className="text-[10px] tabular-nums text-[var(--muted)]">{t.length(part.bars)}</span>
              <span className="part-pad-track">
                <span style={{ width: `${done * 100}%` }} />
              </span>
            </button>
          );
        })}
      </div>
      {parts[0].guess && <p className="text-[11px] leading-snug text-[var(--muted)]">{t.guess}</p>}
    </div>
  );
};
