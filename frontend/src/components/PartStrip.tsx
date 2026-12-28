import React from 'react';
import type { DeckState } from '../api/types';
import type { UiLang } from '../i18n';
import { partAt, partName, partTitle, screenColor } from '../lib/parts';

interface PartStripProps {
  deck: DeckState;
  lang: UiLang;
  hint: string;
  onPart: (index: number, atEnd: boolean) => void;
}

/** The names of a song's parts under its overview, each as wide as the part is long. A click plays it from its first beat. */
export const PartStrip: React.FC<PartStripProps> = ({ deck, lang, hint, onPart }) => {
  const parts = deck.parts ?? [];
  if (!deck.loaded || !parts.length || !deck.duration) return null;
  const now = partAt(parts, deck.pos);

  return (
    <div className="relative h-[22px] w-full">
      {parts.map((part, i) => {
        const color = screenColor(part.label);
        const playing = i === now;
        const waiting = deck.leap?.part === i;
        return (
          <button
            key={part.at}
            onClick={(e) => onPart(i, e.shiftKey)}
            title={`${partTitle(part, lang)} · ${hint}`}
            className={`part-chip absolute top-[2px] h-[18px] rounded-[5px] px-1.5 text-left text-[10px] font-semibold leading-[18px] overflow-hidden hover:brightness-125 ${
              waiting ? 'part-waiting' : ''
            }`}
            style={{
              left: `calc(${(part.at / deck.duration) * 100}% + 1px)`,
              width: `calc(${((part.end - part.at) / deck.duration) * 100}% - 2px)`,
              color: playing ? '#0c0a14' : color,
              background: playing ? color : `color-mix(in srgb, ${color} 16%, transparent)`,
              ['--part' as string]: color,
            }}
          >
            <span>{partName(part.label, lang)}</span>
            {part.of > 1 && <span>&nbsp;{part.nth}</span>}
          </button>
        );
      })}
    </div>
  );
};
