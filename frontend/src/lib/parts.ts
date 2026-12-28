import type { UiLang } from '../i18n';
import type { DeckState, SongPart } from '../api/types';

/** Colours of a song's parts on the dark screens (canvas needs real values; panels use the CSS variables --part-*). */
const SCREEN: Record<string, string> = {
  intro: '#7f8bb8',
  outro: '#7f8bb8',
  verse: '#a78bfa',
  chorus: '#ff8a5c',
  bridge: '#34d399',
  solo: '#fbcf4a',
  instrumental: '#38bdf8',
  break: '#8d8798',
  drop: '#f9567f',
};

const NAMES: Record<UiLang, Record<string, string>> = {
  en: {
    intro: 'Intro',
    verse: 'Verse',
    chorus: 'Chorus',
    bridge: 'Bridge',
    solo: 'Solo',
    instrumental: 'Instrumental',
    break: 'Break',
    drop: 'Drop',
    outro: 'Outro',
  },
  tr: {
    intro: 'Giriş',
    verse: 'Kıta',
    chorus: 'Nakarat',
    bridge: 'Köprü',
    solo: 'Solo',
    instrumental: 'Enstrümantal',
    break: 'Ara',
    drop: 'Patlama',
    outro: 'Kapanış',
  },
};

export const screenColor = (label: string) => SCREEN[label] ?? '#94a3b8';
export const panelColor = (label: string) => `var(--part-${label === 'outro' ? 'intro' : label}, var(--muted))`;
export const partName = (label: string, lang: UiLang) => NAMES[lang][label] ?? label;

/** "Chorus 2"; a part the song has only once goes without a number. */
export const partTitle = (part: SongPart, lang: UiLang) =>
  part.of > 1 ? `${partName(part.label, lang)} ${part.nth}` : partName(part.label, lang);

/** Which part is playing, or -1 before the first one. */
export function partAt(parts: SongPart[] | undefined, seconds: number): number {
  let now = -1;
  (parts ?? []).forEach((p, i) => {
    if (p.at - 0.02 <= seconds) now = i;
  });
  return now;
}

const barSeconds = (part: SongPart) => (part.end - part.at) / Math.max(1, part.bars);

/** Whole bars until `until` (seconds), counted in the bars of the part that is playing. */
export function barsLeft(deck: DeckState, until: number): number {
  const parts = deck.parts ?? [];
  const part = parts[Math.max(0, partAt(parts, deck.pos))];
  return part ? Math.max(0, Math.ceil((until - deck.pos) / barSeconds(part) - 0.05)) : 0;
}
