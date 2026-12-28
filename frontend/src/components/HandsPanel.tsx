import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Mic, Plus, RefreshCw, Trash2, Undo2, Upload, X } from 'lucide-react';
import { api } from '../api/client';
import type { AddPart, BoothState, GridDrum, HandSound } from '../api/types';
import { HANDS_COPY, inWords } from '../handsCopy';
import type { UiLang } from '../i18n';
import { panelColor, partTitle } from '../lib/parts';

interface HandsPanelProps {
  state: BoothState;
  lang: UiLang;
  onDo: (body: Record<string, unknown>) => Promise<void> | void;
  onNotice: (text: string) => void;
}

const LOOPS = [1, 2, 4, 8, 16];
const ROLLS = [0.25, 0.5, 1];
const SOUNDS: HandSound[] = ['vocals', 'drums', 'music', 'all'];
const ADDS: AddPart[] = ['drums', 'bass', 'guitar', 'piano', 'vocals'];
const DRUMS: GridDrum[] = ['kick', 'clap', 'hat', 'tom'];
const PRESETS = ['straight', 'trap', 'reggaeton', 'break'];
const MORE = ['tune', 'pads', 'grid', 'route'] as const;
const KEYS = 'asdfghjk';
const LONGEST = 8; // seconds of a recording

interface PadProps {
  label: string;
  sub?: string | null;
  tone: string;
  on?: boolean;
  waiting?: boolean;
  disabled?: boolean;
  hint?: string;
  onPress: () => void;
}

const Pad: React.FC<PadProps> = ({ label, sub, tone, on, waiting, disabled, hint, onPress }) => (
  <button
    onClick={onPress}
    disabled={disabled}
    aria-pressed={!!on}
    title={hint}
    className={`hand-pad ${on ? 'is-on' : ''} ${waiting ? 'is-waiting' : ''}`}
    style={{ ['--tone' as string]: `var(${tone})` }}
  >
    <span className="hand-pad-label">{label}</span>
    {sub && <span className="hand-pad-sub">{sub}</span>}
  </button>
);

/** What a person can do with the playing song: big pads that work on the beat and let go by themselves. */
export const HandsPanel: React.FC<HandsPanelProps> = ({ state, lang, onDo, onNotice }) => {
  const t = HANDS_COPY[lang];
  const hands = state.hands;
  const [late, setLate] = useState(false);
  const [size, setSize] = useState(0.5);
  const [held, setHeld] = useState<HandSound | null>(null);
  const [more, setMore] = useState<(typeof MORE)[number] | null>(null);
  const [asked, setAsked] = useState<string | null>(null); // pressed, and not yet heard
  const [recording, setRecording] = useState<MediaRecorder | null>(null);
  const [volume, setVolume] = useState<number | null>(null);
  const down = useRef<Promise<void> | void>(undefined);
  const file = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!asked) return;
    const timer = window.setTimeout(() => setAsked(null), 1100);
    return () => window.clearTimeout(timer);
  }, [asked]);

  // A finger that leaves the page lifts too
  useEffect(() => {
    if (!held) return;
    const lift = () => {
      setHeld(null);
      Promise.resolve(down.current).then(() => onDo({ do: 'roll', down: false }));
    };
    const ends = ['pointerup', 'pointercancel', 'blur', 'keyup'] as const;
    ends.forEach((name) => window.addEventListener(name, lift));
    return () => ends.forEach((name) => window.removeEventListener(name, lift));
  }, [held, onDo]);

  // The voice's pads on the keyboard, while they are open
  const plays = more === 'tune' && !!hands?.ok;
  useEffect(() => {
    if (!plays) return;
    const key = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      const pad = KEYS.indexOf(e.key.toLowerCase());
      if (pad < 0 || e.repeat || e.metaKey || e.ctrlKey || e.altKey || tag === 'SELECT' || tag === 'TEXTAREA') return;
      setAsked(`note:${pad}`);
      onDo({ do: 'tune', note: pad });
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [plays, onDo]);

  if (!hands) return null;

  const lead = state.ahead ? state.decks[state.ahead.out] : state.decks[state.mixer.master_deck || 'A'];
  const parts = lead.parts ?? [];
  const when = late ? 'end' : 'now';
  const laid = (what: string, part?: string) => hands.laid.find((v) => v.what === what && (part === undefined || v.part === part) && !v.leaving);
  const press = (key: string, body: Record<string, unknown>) => {
    setAsked(key);
    onDo(body);
  };
  const busy = !!hands.loop || hands.laid.length > 0 || hands.route.length > 0;
  const off = (part: HandSound) => !hands.ok || (part !== 'all' && !hands.split);
  const loopPart = hands.loop?.on ? hands.loop : null;

  const hold = (part: HandSound) => {
    if (held) return;
    if (late) {
      press(`roll:${part}`, { do: 'roll', part, when: 'end' });
      return;
    }
    setHeld(part);
    down.current = onDo({ do: 'roll', part, beats: size, down: true });
  };

  const keep = async (sound: Blob, name: string) => {
    if (sound.size > 4 * 1024 * 1024) {
      onNotice(inWords('That sound is too long.', lang));
      return;
    }
    try {
      await api.keepSound(sound, name);
    } catch (err) {
      onNotice(inWords(err instanceof Error ? err.message : '', lang));
    }
  };

  const record = async () => {
    if (recording) {
      recording.stop();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      const pieces: Blob[] = [];
      const timer = window.setTimeout(() => recorder.state === 'recording' && recorder.stop(), LONGEST * 1000);
      recorder.ondataavailable = (e) => pieces.push(e.data);
      recorder.onstop = () => {
        window.clearTimeout(timer);
        stream.getTracks().forEach((track) => track.stop());
        setRecording(null);
        keep(new Blob(pieces), `${t.mySound} ${hands.pads.filter((p) => p.kind === 'sound').length + 1}`);
      };
      recorder.start();
      setRecording(recorder);
    } catch {
      onNotice(t.noMic);
    }
  };

  return (
    <section aria-label={t.title} className="studio-panel rounded-2xl p-3 sm:p-4 flex flex-col gap-3.5">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <h2 className="font-display text-lg font-semibold leading-tight text-[var(--ink)]">{t.title}</h2>
          <p className="text-xs text-[var(--muted)]" aria-live="polite">
            {hands.ok ? (hands.split ? t.intro : t.notSplit) : inWords(hands.why ?? '', lang)}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {busy && (
            <button onClick={() => press('stop', { do: 'stop' })} className="hand-small is-strong">
              <X className="w-3.5 h-3.5" /> {t.stop}
            </button>
          )}
          <label className="flex items-center gap-2 text-xs text-[var(--ink-2)]" title={t.volumeHint}>
            {t.volume}
            <input
              type="range"
              min={0}
              max={1.5}
              step={0.05}
              value={volume ?? hands.volume}
              onChange={(e) => setVolume(Number(e.target.value))}
              onPointerUp={() => volume !== null && onDo({ do: 'volume', value: volume })}
              onKeyUp={() => volume !== null && onDo({ do: 'volume', value: volume })}
              className="w-20 accent-[var(--violet)]"
            />
          </label>
          <div className="flex items-center rounded-xl border border-[var(--line)] bg-[var(--panel)] p-0.5 text-xs font-semibold">
            {[false, true].map((mode) => (
              <button
                key={String(mode)}
                onClick={() => setLate(mode)}
                aria-pressed={late === mode}
                disabled={mode && !hands.parts}
                title={mode ? t.lateHint : t.nowHint}
                className={`rounded-lg px-3 py-1.5 disabled:opacity-40 ${
                  late === mode ? 'bg-[var(--violet-soft)] text-[var(--ink)]' : 'text-[var(--muted)] hover:text-[var(--ink)]'
                }`}
              >
                {mode ? t.late : t.now}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-6 gap-y-3.5">
        <div className="hand-block">
          <h3>
            {t.loop} <span>{t.loopHint}</span>
          </h3>
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
            {LOOPS.map((beats) => (
              <Pad
                key={beats}
                label={String(beats)}
                sub={t.beats(beats)}
                tone="--violet"
                on={hands.loop?.beats === beats && hands.loop.on}
                waiting={(hands.loop?.beats === beats && !hands.loop.on) || asked === `loop:${beats}`}
                disabled={!hands.ok}
                onPress={() => press(`loop:${beats}`, { do: 'loop', beats, when })}
              />
            ))}
            <Pad
              label={t.part}
              sub={parts.length ? t.partSub : t.unknown}
              tone="--violet"
              on={hands.loop?.beats === 'part' && hands.loop.on}
              waiting={(hands.loop?.beats === 'part' && !hands.loop.on) || asked === 'loop:part'}
              disabled={!hands.ok || !hands.parts}
              onPress={() => press('loop:part', { do: 'loop', beats: 'part', when })}
            />
          </div>
        </div>

        <div className="hand-block">
          <h3>
            {t.add} <span>{t.addHint}</span>
          </h3>
          <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
            {ADDS.map((part) => {
              const voice = laid('add', part);
              const ready = hands.add[part];
              const none = !(part in hands.add);
              return (
                <div key={part} className="relative">
                  <Pad
                    label={t.adds[part]}
                    sub={voice?.title ?? (none ? t.noFit : ready ? ready.title : t.searching)}
                    tone="--coral"
                    on={!!voice?.on}
                    waiting={(voice && !voice.on) || asked === `add:${part}`}
                    disabled={!hands.ok || (!voice && !ready)}
                    hint={voice?.title ?? ready?.title ?? undefined}
                    onPress={() => press(`add:${part}`, { do: 'add', part, when })}
                  />
                  {ready && (
                    <button
                      onClick={() => press(`add:${part}`, { do: 'add', part, other: true })}
                      disabled={!hands.ok}
                      aria-label={t.otherOf(t.adds[part])}
                      title={t.otherOf(t.adds[part])}
                      className="hand-corner"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <div className="hand-block">
          <h3>
            {late ? t.fill : t.roll} <span>{late ? t.fillHint : t.rollHint}</span>
            {!late && (
              <span className="ml-auto flex gap-1">
                {ROLLS.map((beats) => (
                  <button key={beats} onClick={() => setSize(beats)} aria-pressed={size === beats} className="hand-size">
                    {t.sizes[String(beats)]}
                  </button>
                ))}
              </span>
            )}
          </h3>
          <div className="grid grid-cols-4 gap-2">
            {SOUNDS.map((part) => (
              <button
                key={part}
                disabled={off(part)}
                onPointerDown={() => hold(part)}
                onKeyDown={(e) => (e.key === ' ' || e.key === 'Enter') && !e.repeat && (e.preventDefault(), hold(part))}
                onContextMenu={(e) => e.preventDefault()}
                className={`hand-pad select-none touch-none ${held === part || laid('roll', part)?.on ? 'is-on' : ''} ${
                  asked === `roll:${part}` || (laid('roll', part) && !laid('roll', part)?.on) ? 'is-waiting' : ''
                }`}
                style={{ ['--tone' as string]: 'var(--part-solo)' }}
              >
                <span className="hand-pad-label">{t.sounds[part]}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="hand-block">
          <h3>
            {t.echo} <span>{late ? t.echoLateHint : t.echoHint}</span>
          </h3>
          <div className="grid grid-cols-4 gap-2">
            {SOUNDS.map((part) => (
              <Pad
                key={part}
                label={t.sounds[part]}
                tone="--part-instrumental"
                on={!!laid('echo', part)?.on}
                waiting={(laid('echo', part) && !laid('echo', part)?.on) || asked === `echo:${part}`}
                disabled={off(part)}
                onPress={() => press(`echo:${part}`, { do: 'echo', part, when })}
              />
            ))}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 border-t border-[var(--line)] pt-3">
        {MORE.map((name) => {
          const live = name === 'pads' ? hands.laid.some((v) => v.what === 'pad') : name === 'grid' ? !!laid('grid') : name === 'tune' ? !!laid('line') : hands.route.length > 0;
          return (
            <button
              key={name}
              onClick={() => setMore(more === name ? null : name)}
              aria-expanded={more === name}
              className={`hand-small ${more === name ? 'is-open' : ''}`}
            >
              {live && <span className="w-2 h-2 rounded-full bg-[var(--mint)]" />}
              {t.more[name]}
            </button>
          );
        })}
      </div>

      {more === 'tune' && (
        <div className="hand-block">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <p className="text-xs text-[var(--ink-2)] basis-full sm:basis-auto sm:flex-1">
              {hands.tune.caught ? <strong className="text-[var(--ink)]">{t.tuneOf(hands.tune.word, hands.tune.song)}</strong> : t.tuneHint}
            </p>
            <button
              onClick={() => press('catch', { do: 'tune', catch: true })}
              disabled={off('vocals')}
              title={t.catchHint}
              className={`hand-small ${hands.tune.caught ? '' : 'is-strong'} ${asked === 'catch' ? 'opacity-70' : ''}`}
            >
              <Mic className="w-3.5 h-3.5" /> {hands.tune.caught ? t.catchOther : t.catch}
            </button>
          </div>
          <div className="grid grid-cols-4 sm:grid-cols-8 gap-2">
            {[...KEYS].map((letter, pad) => {
              const note = hands.tune.notes?.[pad];
              return (
                <button
                  key={letter}
                  disabled={!hands.ok || (!hands.tune.caught && !hands.split)}
                  onPointerDown={() => press(`note:${pad}`, { do: 'tune', note: pad })}
                  onKeyDown={(e) => (e.key === ' ' || e.key === 'Enter') && !e.repeat && (e.preventDefault(), press(`note:${pad}`, { do: 'tune', note: pad }))}
                  className={`hand-pad select-none ${asked === `note:${pad}` || laid('note', String(pad))?.on ? 'is-on' : ''}`}
                  style={{ ['--tone' as string]: 'var(--part-chorus)' }}
                >
                  <span className="hand-pad-label">{note === undefined ? pad + 1 : t.notes[note % 12]}</span>
                  <span className="hand-pad-sub hidden sm:block uppercase">{letter}</span>
                </button>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => press('keep', { do: 'tune', keep: !laid('line') })}
              disabled={!hands.ok || (!hands.tune.caught && !hands.split)}
              className={`hand-small ${laid('line') ? 'is-strong' : ''} ${asked === 'keep' ? 'opacity-70' : ''}`}
            >
              {laid('line') ? t.keepOff : t.keep}
            </button>
            {hands.tune.line.length > 0 && (
              <>
                <button onClick={() => onDo({ do: 'tune', undo: true })} className="hand-small">
                  <Undo2 className="w-3.5 h-3.5" /> {t.undo}
                </button>
                <button onClick={() => onDo({ do: 'tune', clear: true })} className="hand-small">
                  <Trash2 className="w-3.5 h-3.5" /> {t.clear}
                </button>
              </>
            )}
            <label className="flex items-center gap-2 text-xs text-[var(--ink-2)] sm:ml-auto">
              <input
                type="checkbox"
                checked={hands.tune.alone}
                onChange={(e) => onDo({ do: 'tune', alone: e.target.checked })}
                className="accent-[var(--violet)] w-4 h-4"
              />
              {t.singerRests}
            </label>
          </div>
          {(laid('line') || hands.tune.line.length > 0) && (
            <>
              <p className="text-xs text-[var(--muted)]">{t.keepHint}</p>
              <div className="tune-line">
                {hands.tune.line.map(([step, pad]) => {
                  const note = hands.tune.notes?.[pad];
                  const name = note === undefined ? String(pad + 1) : t.notes[note % 12];
                  return (
                    <button
                      key={step}
                      onClick={() => onDo({ do: 'tune', drop: step })}
                      aria-label={t.noteAt(name, Math.floor(step / 4) + 1)}
                      title={t.noteAt(name, Math.floor(step / 4) + 1)}
                      style={{ left: `${(step / 32) * 100}%`, bottom: `${6 + pad * 9}px` }}
                    />
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}

      {more === 'pads' && (
        <div className="hand-block">
          <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--ink-2)]">
            {loopPart ? (
              <>
                <span>{t.saveAsk}</span>
                {SOUNDS.map((part) => (
                  <button key={part} disabled={off(part)} onClick={() => press(`save:${part}`, { do: 'save', part })} className="hand-small">
                    <Plus className="w-3.5 h-3.5" /> {t.sounds[part]}
                  </button>
                ))}
              </>
            ) : (
              <span>{t.saveFirst}</span>
            )}
            <span className="sm:ml-auto flex flex-wrap gap-2">
              {!!navigator.mediaDevices && typeof MediaRecorder !== 'undefined' && (
                <button onClick={record} className={`hand-small ${recording ? 'is-strong' : ''}`}>
                  {recording ? <Check className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />} {recording ? t.recordEnd : t.record}
                </button>
              )}
              <button onClick={() => file.current?.click()} className="hand-small">
                <Upload className="w-3.5 h-3.5" /> {t.upload}
              </button>
              <input
                ref={file}
                type="file"
                accept="audio/*"
                className="hidden"
                onChange={(e) => {
                  const chosen = e.target.files?.[0];
                  if (chosen) keep(chosen, chosen.name.replace(/\.[^.]+$/, ''));
                  e.target.value = '';
                }}
              />
            </span>
          </div>
          {hands.pads.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-6 gap-2">
              {hands.pads.map((pad) => {
                const voice = laid('pad', pad.id);
                return (
                  <div key={pad.id} className="relative">
                    <Pad
                      label={pad.name}
                      sub={pad.kind === 'loop' ? `${t.sounds[pad.part ?? 'all']}, ${pad.beats} ${t.beats(pad.beats ?? 0)}` : t.oneShot}
                      tone={pad.kind === 'loop' ? '--violet' : '--part-drop'}
                      on={!!voice?.on}
                      waiting={(voice && !voice.on) || asked === pad.id}
                      disabled={pad.kind === 'loop' && !hands.ok}
                      onPress={() => press(pad.id, { do: 'pad', id: pad.id, when })}
                    />
                    <button
                      onClick={() => window.confirm(t.deleteAsk(pad.name)) && onDo({ do: 'drop_pad', id: pad.id })}
                      aria-label={t.deleteOf(pad.name)}
                      title={t.deleteOf(pad.name)}
                      className="hand-corner"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {more === 'grid' && (
        <div className="hand-block">
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => press('grid', { do: 'grid', on: !laid('grid') })}
              disabled={!hands.ok}
              className={`hand-small is-strong ${asked === 'grid' ? 'opacity-70' : ''}`}
            >
              {laid('grid') ? t.gridOff : t.gridOn}
            </button>
            {PRESETS.map((preset) => (
              <button
                key={preset}
                onClick={() => onDo({ do: 'grid', preset })}
                disabled={!hands.ok}
                aria-pressed={hands.grid.preset === preset}
                className={`hand-small ${hands.grid.preset === preset ? 'is-open' : ''}`}
              >
                {t.presets[preset]}
              </button>
            ))}
            <label className="flex items-center gap-2 text-xs text-[var(--ink-2)] sm:ml-auto">
              <input
                type="checkbox"
                checked={hands.grid.alone}
                disabled={!hands.ok}
                onChange={(e) => onDo({ do: 'grid', alone: e.target.checked })}
                className="accent-[var(--violet)] w-4 h-4"
              />
              {t.alone}
            </label>
          </div>
          <div className="flex flex-col gap-1.5">
            {DRUMS.map((drum) => (
              <div key={drum} className="flex items-center gap-2">
                <span className="w-11 sm:w-14 shrink-0 text-xs font-semibold text-[var(--ink-2)]">{t.drums[drum]}</span>
                <div className="grid flex-1 grid-cols-[repeat(16,minmax(0,1fr))] gap-[3px] sm:gap-1.5">
                  {hands.grid.steps[drum].map((on, step) => (
                    <button
                      key={step}
                      disabled={!hands.ok}
                      aria-label={t.stepOf(t.drums[drum], step + 1)}
                      aria-pressed={on}
                      onClick={() => onDo({ do: 'grid', drum, step, value: !on })}
                      className={`grid-step ${on ? 'is-on' : ''} ${Math.floor(step / 4) % 2 ? 'is-even' : ''}`}
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {more === 'route' && (
        <div className="hand-block">
          <p className="text-xs text-[var(--ink-2)]">{parts.length ? t.routeHint : t.unknown}</p>
          <div className="flex flex-wrap gap-2">
            {parts.map((part, i) => (
              <button
                key={part.at}
                onClick={() => press(`route:${i}`, { do: 'route', add: i })}
                disabled={!hands.ok}
                className="hand-small"
                style={{ borderColor: panelColor(part.label) }}
              >
                <Plus className="w-3.5 h-3.5" /> {partTitle(part, lang)}
              </button>
            ))}
          </div>
          {hands.route.length > 0 && (
            <ol className="flex flex-wrap items-center gap-2">
              {hands.route.map((index, i) => (
                <li key={`${i}-${index}`} className="route-chip" style={{ ['--tone' as string]: parts[index] ? panelColor(parts[index].label) : 'var(--violet)' }}>
                  <span className="tabular-nums text-[var(--muted)]">{i + 1}</span>
                  <span className="font-semibold">{parts[index] ? partTitle(parts[index], lang) : '…'}</span>
                  {i > 0 && (
                    <button onClick={() => onDo({ do: 'route', from: i, to: i - 1 })} aria-label={t.earlier} title={t.earlier}>
                      <ArrowLeft className="w-3.5 h-3.5" />
                    </button>
                  )}
                  {i < hands.route.length - 1 && (
                    <button onClick={() => onDo({ do: 'route', from: i, to: i + 1 })} aria-label={t.later} title={t.later}>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button onClick={() => onDo({ do: 'route', drop: i })} aria-label={t.takeOut} title={t.takeOut}>
                    <X className="w-3.5 h-3.5" />
                  </button>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </section>
  );
};
