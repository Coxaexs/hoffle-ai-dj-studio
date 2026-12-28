export interface WaveData {
  low: string;
  mid: string;
  high: string;
  rate: number;
}

/** One part of a song (verse, chorus, ...), times in seconds. "guess": worked out by ear, the song was never analysed. */
export interface SongPart {
  label: string;
  nth: number;
  of: number;
  at: number;
  end: number;
  bars: number;
  guess: boolean;
}

export type AheadWish = 'now' | 'end' | 'stay' | 'again' | 'other';

/** What the DJ is about to do (backend/engine/ahead.py). Times are seconds of the song that is playing. */
export interface Ahead {
  out: 'A' | 'B';
  into: 'A' | 'B' | null;
  at: number;
  started: boolean;
  asked: boolean;
  fixed: boolean;
  can: AheadWish[];
  again: number | null;
  start?: number;
  leaves?: number;
  end?: number;
  in_start?: number;
  in_at?: number;
  rate?: number;
  bars?: number;
  move?: string;
}

export interface DeckState {
  name: 'A' | 'B' | 'C';
  loaded: boolean;
  loading: string | null;
  error: string | null;
  title: string | null;
  artist: string | null;
  thumbnail: string | null;
  duration: number;
  bpm: number | null;
  bpm_scale: number;
  first_beat: number;
  key: string | null;
  camelot: string | null;
  energy: number | null;
  music_end: number;
  pos: number;
  playing: boolean;
  rate: number;
  pitch: number;
  range: number;
  sync: boolean;
  cue: number;
  hotcues: (number | null)[];
  loop: { in: number; out: number | null; on: boolean } | null;
  slip: boolean;
  reverse: boolean;
  quantize: boolean;
  vinyl: boolean;
  keylock: boolean;
  trim: number;
  eq: { hi: number; mid: number; low: number };
  color: number;
  color_fx: string;
  fader: number;
  xf: 'A' | 'THRU' | 'B';
  level: number;
  wave_id: number;
  wave?: WaveData | null;
  karaoke: boolean;
  stems: {
    status: 'separating' | 'ready' | 'failed' | null;
    extra: boolean;
    gain: Record<string, number>;
  };
  words: boolean | null;
  parts?: SongPart[];
  /** A jump to one of the parts that waits for its bar line (seconds). */
  leap?: { part: number; at: number } | null;
  mood?: { words: string[]; name: string | null } | null;
  track_id?: string;
  has_lyrics?: boolean;
}

export interface TransitionState {
  style: string;
  label: string;
  from: string;
  to: string;
  beats: number;
  progress: number;
  started: boolean;
  starts_in_beats?: number | null;
  done?: boolean;
  why?: string | null;
}

export interface StationInfo {
  id: string;
  label: string;
  emoji: string;
  songs: number;
}

export interface LightFrame {
  kick: number;
  snare: number;
  bass: number;
  vocals: number;
  melody: number;
  level: number;
  beat: number;
  bpm: number;
  stems: boolean;
  notes: number[];
}

export interface CrateItem {
  id?: string;
  title: string;
  artist?: string;
  thumbnail?: string | null;
  duration?: number;
  bpm?: number | null;
  camelot?: string | null;
  energy?: number | null;
  has_stems?: boolean;
  next?: boolean;
}

export type HandSound = 'vocals' | 'drums' | 'music' | 'all';
export type AddPart = 'drums' | 'bass' | 'guitar' | 'piano' | 'vocals';
export type GridDrum = 'kick' | 'clap' | 'hat' | 'tom';

/** What people are doing with the playing song by hand (backend/engine/hands.py). */
export interface HandsState {
  ok: boolean;
  why: string | null;
  split: boolean;
  parts: boolean;
  loop: { beats: number | 'part'; part: number | null; on: boolean; in: number; out: number } | null;
  laid: Array<{ what: 'roll' | 'echo' | 'add' | 'pad' | 'grid' | 'note' | 'line'; part: string; title: string | null; on: boolean; leaving: boolean }>;
  /** null: still being made ready. A part that is not here has nothing that fits this song. */
  add: Partial<Record<AddPart, { title: string | null } | null>>;
  route: number[];
  grid: { steps: Record<GridDrum, boolean[]>; preset: string | null; alone: boolean };
  pads: Array<{ id: string; kind: 'loop' | 'sound'; part: HandSound | null; name: string; beats: number | null; seconds: number | null }>;
  volume: number;
  /** A word of the singer on eight notes (MIDI) of the song's scale; notes: null until they are made for this song. */
  tune: {
    caught: boolean;
    word: string | null;
    song: string | null;
    notes: number[] | null;
    /** [quarter of a beat in two bars, pad] */
    line: Array<[number, number]>;
    alone: boolean;
  };
  ideas: SongIdea[];
}

/** A song that would go well next, and what speaks for it (backend/engine/ideas.py). */
export interface SongIdea {
  id: string;
  title: string;
  artist: string | null;
  bpm: number | null;
  camelot: string | null;
  why: string[];
}

export interface BoothState {
  ahead?: Ahead | null;
  hands?: HandsState;
  active: boolean;
  kind: string;
  live: boolean;
  paused: boolean;
  notice: string | null;
  decks: Record<'A' | 'B' | 'C', DeckState>;
  mixer: {
    xfader: number;
    xf_curve: 'smooth' | 'sharp';
    master: number;
    sampler: number;
    master_deck: 'A' | 'B' | null;
    level: [number, number];
  };
  fx: {
    type: string;
    beat: number;
    level: number;
    on: boolean;
    target: 'master' | 'A' | 'B';
  };
  transition: TransitionState | null;
  loops: Array<{ id?: string; part?: string; title?: string; level?: number }>;
  auto: {
    on: boolean;
    style: string;
    beats: number | null;
    mode: 'auto' | 'real';
    vibe: 'chill' | 'club' | 'hype';
    three: boolean;
    ai: boolean;
    top: boolean;
    lyrics: boolean;
    moves?: boolean;
    spin: boolean;
    autoplay: boolean;
    station: string | null;
    stations: StationInfo[];
    real?: {
      vibe?: string;
      energy?: number;
      target_energy?: number;
      next_title?: string | null;
      status?: string | null;
      plan?: string | null;
      moves?: Record<string, Array<{ name: string; at: number }>>;
      [k: string]: unknown;
    } | null;
  };
  stems: { on: boolean; available: boolean };
  crate: CrateItem[];
  history: Array<{ title: string; artist?: string; thumbnail?: string; at: number }>;
  mix: {
    out: 'A' | 'B';
    in: 'A' | 'B';
    saved: MixSpec | null;
    stems: boolean;
    plan: { out_at: number; in_at: number } | null;
  } | null;
  lights: LightFrame;
  recording: {
    recording: boolean;
    path?: string;
    filename?: string;
    format?: string;
    seconds?: number;
  };
  prep: {
    running: PrepJob | null;
    counts: { queued: number; done: number; failed: number; total: number };
  };
  catalog?: {
    styles?: Record<string, [string, number]>;
    fx_types?: string[];
    fx_beats?: number[];
    color_fx?: string[];
    samples?: string[];
  };
}

export interface MixSpec {
  beats: number;
  out_at: number | null;
  in_at: number | null;
  in_start: number;
  lanes: Record<string, [number, number][]>;
}

export interface LibraryTrack {
  id: string;
  path: string;
  filename: string;
  format: string;
  size_bytes: number;
  title: string;
  artist: string;
  album: string;
  genre: string;
  display_title: string;
  duration: number;
  bitrate: number;
  samplerate: number;
  thumbnail: string | null;
  yt_id: string | null;
  keys: string[];
  analyzed: boolean;
  bpm: number | null;
  key: string | null;
  camelot: string | null;
  energy: number | null;
  loudness_db: number | null;
  lufs: number | null;
  has_stems: boolean;
  has_extra_stems: boolean;
  stem_digest: string | null;
  has_lyrics: boolean;
  has_words: boolean;
  has_brain: boolean;
  sections: string[];
  stations: string[];
  compat?: number;
}

export interface PrepJob {
  id: string;
  track_id: string;
  title: string;
  stages: string[];
  status: 'queued' | 'running' | 'done' | 'failed' | 'cancelled';
  current_stage: string | null;
  completed_stages: string[];
  progress: number;
  error: string | null;
}

export interface LyricsWord {
  0: number | null;
  1: number | null;
  2: string;
  3: number[];
  4?: number;
}

export interface LyricsLine {
  at: number | null;
  end: number | null;
  text: string;
  words: [number | null, number | null, string, number[], number?][];
}

export interface LyricsDoc {
  source: string;
  mode: string;
  word_timed: boolean;
  offset: number;
  lines: LyricsLine[];
  language?: string | null;
}

export interface DataRepoEntry {
  id: string;
  name: string;
  url: string;
  path: string;
  branch: string;
  auto_sync?: boolean;
  last_sync: number | null;
  exists?: boolean;
  is_git?: boolean;
  stats?: Record<string, number | boolean>;
}

export interface SystemCapabilities {
  os: string;
  arch: string;
  python: string;
  cpu_cores: number;
  gpu: { accelerator: string; name: string; apple_silicon?: boolean };
  tools: Record<string, { installed: boolean; path?: string | null; hint?: string }>;
  extras: Record<
    string,
    { installed: boolean; label: string; description: string; size_hint: string; mms_align?: boolean }
  >;
  install_jobs: Record<string, { extra: string; status: string; log: string[]; error?: string | null }>;
  native_devices: Array<{ index: number; name: string; channels: number; samplerate: number }>;
  brain_summary: Record<string, number | boolean>;
}

declare global {
  interface Window {
    hoffleDesktop?: {
      isElectron: boolean;
      platform: string;
      openFolder: () => Promise<string | null>;
      openAudioFiles: () => Promise<string[]>;
      getFilePath: (file: File) => string | null;
      openExternal: (url: string) => void;
    };
  }
}
