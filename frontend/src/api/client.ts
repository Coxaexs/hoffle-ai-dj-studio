import type {
  BoothState,
  DataRepoEntry,
  LibraryTrack,
  LyricsDoc,
  MixSpec,
  SystemCapabilities,
} from './types';
import { at, SHARED, socketAt } from '../lib/where';

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(at(url), {
    ...init,
    headers: {
      ...(init?.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      ...(init?.headers || {}),
    },
  });
  if (!res.ok) {
    let msg = `${res.status} ${res.statusText}`;
    try {
      const data = await res.json();
      if (data?.detail) msg = String(data.detail);
    } catch {
      // ignore
    }
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}

export const api = {
  // Booth
  getBoothState: (full = false) => request<BoothState>(`/api/booth/state?full=${full}`),
  command: (body: Record<string, unknown>) =>
    request<BoothState>('/api/booth/command', { method: 'POST', body: JSON.stringify(body) }),
  previewMix: async (out_deck: string, in_deck: string, mix: MixSpec): Promise<Blob> => {
    const res = await fetch(at('/api/booth/mix/preview'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ out_deck, in_deck, mix }),
    });
    if (!res.ok) {
      let msg = res.statusText;
      try {
        const d = await res.json();
        if (d?.detail) msg = d.detail;
      } catch {}
      throw new Error(msg);
    }
    return res.blob();
  },
  keepSound: (sound: Blob, name: string) =>
    request<BoothState>(`/api/pads/sound?name=${encodeURIComponent(name)}`, {
      method: 'POST',
      body: sound,
      headers: { 'Content-Type': 'application/octet-stream' },
    }),
  getSavedMixes: () => request<{ mixes: Array<{ pair: string; out: string; in: string; mix: MixSpec; at: number }> }>('/api/mixes'),

  // Library
  getLibrary: (params?: {
    q?: string;
    station?: string;
    min_bpm?: number;
    max_bpm?: number;
    stems_only?: boolean;
    match_deck?: string;
  }) => {
    const sp = new URLSearchParams();
    if (params?.q) sp.set('q', params.q);
    if (params?.station) sp.set('station', params.station);
    if (params?.min_bpm) sp.set('min_bpm', String(params.min_bpm));
    if (params?.max_bpm) sp.set('max_bpm', String(params.max_bpm));
    if (params?.stems_only) sp.set('stems_only', 'true');
    if (params?.match_deck) sp.set('match_deck', params.match_deck);
    return request<{ tracks: LibraryTrack[]; folders: string[]; stations: BoothState['auto']['stations'] }>(
      `/api/library?${sp.toString()}`,
    );
  },
  addFolder: (path: string) =>
    request<{ folders: string[]; scan: Record<string, number> }>('/api/library/folders', {
      method: 'POST',
      body: JSON.stringify({ path }),
    }),
  removeFolder: (path: string) =>
    request<{ folders: string[] }>(`/api/library/folders?path=${encodeURIComponent(path)}`, {
      method: 'DELETE',
    }),
  scanLibrary: () => request<{ scan: Record<string, number> }>('/api/library/scan', { method: 'POST' }),
  importPaths: (paths: string[], opts?: { enqueue?: boolean; load_deck?: string; auto_prep?: boolean }) =>
    request<{ imported: LibraryTrack[]; count: number }>('/api/library/import-paths', {
      method: 'POST',
      body: JSON.stringify({ paths, ...opts }),
    }),
  uploadAudioFiles: (files: File[], opts?: { enqueue?: boolean; load_deck?: string }) => {
    const fd = new FormData();
    files.forEach((f) => fd.append('files', f));
    const sp = new URLSearchParams();
    if (opts?.enqueue) sp.set('enqueue', 'true');
    if (opts?.load_deck) sp.set('load_deck', opts.load_deck);
    return request<{ imported: LibraryTrack[]; count: number }>(`/api/library/upload?${sp.toString()}`, {
      method: 'POST',
      body: fd,
    });
  },
  deleteTrack: (trackId: string) => request<{ ok: boolean }>(`/api/library/tracks/${trackId}`, { method: 'DELETE' }),
  getSmartMixes: () =>
    request<{ playlists: Array<{ name: string; description: string; songs: Array<{ id: string; title: string; bpm?: number; camelot?: string }> }> }>(
      '/api/library/smart-mixes',
    ),

  // Queue
  addToQueue: (track_ids: string[], opts?: { play_next?: boolean; clear_first?: boolean }) =>
    request('/api/queue/add', { method: 'POST', body: JSON.stringify({ track_ids, ...opts }) }),
  removeFromQueue: (index: number) => request(`/api/queue/${index}`, { method: 'DELETE' }),
  clearQueue: () => request('/api/queue', { method: 'DELETE' }),
  reorderQueue: (from_index: number, to_index: number) =>
    request('/api/queue/reorder', { method: 'POST', body: JSON.stringify({ from_index, to_index }) }),
  smartOrderQueue: () => request('/api/queue/smart-order', { method: 'POST' }),

  // Prep Lab
  getPrepStatus: () => request<Record<string, unknown>>('/api/prep/status'),
  enqueuePrep: (track_ids: string[], stages: string[]) =>
    request('/api/prep/enqueue', { method: 'POST', body: JSON.stringify({ track_ids, stages }) }),
  prepAll: (stages: string[]) => {
    const sp = new URLSearchParams();
    stages.forEach((s) => sp.append('stages', s));
    return request(`/api/prep/all?${sp.toString()}`, { method: 'POST' });
  },
  pausePrep: (paused: boolean) => request(`/api/prep/pause?paused=${paused}`, { method: 'POST' }),
  cancelPrep: () => request('/api/prep/cancel', { method: 'POST' }),
  clearPrep: () => request('/api/prep/clear', { method: 'POST' }),

  // Lyrics
  getLyrics: (trackId: string, opts?: { fetch?: boolean; force_whisper?: boolean; refresh?: boolean }) => {
    const sp = new URLSearchParams();
    if (opts?.fetch) sp.set('fetch', 'true');
    if (opts?.force_whisper) sp.set('force_whisper', 'true');
    if (opts?.refresh) sp.set('refresh', 'true');
    return request<LyricsDoc>(`/api/tracks/${trackId}/lyrics?${sp.toString()}`);
  },
  shiftLyrics: (trackId: string, delta: number) =>
    request<LyricsDoc>(`/api/tracks/${trackId}/lyrics/offset`, {
      method: 'POST',
      body: JSON.stringify({ delta }),
    }),

  // Recordings
  getRecordings: () =>
    request<{
      state: BoothState['recording'];
      files: Array<{ filename: string; path: string; format: string; size_bytes: number; created_at: number }>;
    }>('/api/recordings'),
  startRecording: (format?: string, name?: string) =>
    request('/api/recordings/start', { method: 'POST', body: JSON.stringify({ format, name }) }),
  stopRecording: () => request('/api/recordings/stop', { method: 'POST' }),

  // Data Repos
  getDataRepos: () =>
    request<{ repos: DataRepoEntry[]; local: Record<string, number | boolean>; data_dir: string }>('/api/data-repos'),
  connectDataRepo: (payload: { source: string; name?: string; branch?: string; import_now?: boolean }) =>
    request('/api/data-repos/connect', { method: 'POST', body: JSON.stringify(payload) }),
  syncDataRepo: (repoId: string, pull = true, overwrite = false) =>
    request(`/api/data-repos/${repoId}/sync?pull=${pull}&overwrite=${overwrite}`, { method: 'POST' }),
  syncAllDataRepos: () => request('/api/data-repos/sync-all', { method: 'POST' }),
  setDataRepoAutoSync: (repoId: string, auto_sync: boolean) =>
    request(`/api/data-repos/${repoId}`, { method: 'PATCH', body: JSON.stringify({ auto_sync }) }),
  removeDataRepo: (repoId: string, deleteClone = false) =>
    request(`/api/data-repos/${repoId}?delete_clone=${deleteClone}`, { method: 'DELETE' }),
  exportDataRepo: (payload: {
    target_path: string;
    commit_message: string;
    push: boolean;
    init_git: boolean;
    remote_url: string;
  }) => request('/api/data-repos/export', { method: 'POST', body: JSON.stringify(payload) }),

  // System & Settings
  getCapabilities: () => request<SystemCapabilities>('/api/system/capabilities'),
  installExtra: (extraName: string) => request(`/api/system/install/${extraName}`, { method: 'POST' }),
  getSettings: () => request<Record<string, unknown>>('/api/settings'),
  saveSettings: (updates: Record<string, unknown>) =>
    request<Record<string, unknown>>('/api/settings', { method: 'PUT', body: JSON.stringify(updates) }),
};

/** Real-time WebSocket 48 kHz PCM -> AudioWorklet speaker engine */
export class LiveAudioPlayer {
  private ctx: AudioContext | null = null;
  private node: AudioWorkletNode | null = null;
  private gain: GainNode | null = null;
  private ws: WebSocket | null = null;
  private reconnectTimer: number | null = null;
  public active = false;
  public muted = false;
  public volume = 1.0;
  /** Seconds from a sound's arrival here to the ear: what is shown over the internet waits as long. */
  public delay = 0;

  async start(): Promise<boolean> {
    if (this.active && this.ctx && this.ctx.state === 'running') return true;
    try {
      if (!this.ctx) {
        this.ctx = new AudioContext({ sampleRate: 48000, latencyHint: 'interactive' });
        await this.ctx.audioWorklet.addModule(at('/pcm-worklet.js'));
        this.node = new AudioWorkletNode(this.ctx, 'pcm-stream-processor', {
          outputChannelCount: [2],
          // Over the internet sound arrives in bursts: a longer buffer rides over them.
          processorOptions: SHARED ? { start: 0.4, most: 1.2 } : {},
        });
        this.node.port.onmessage = (ev) => {
          this.delay = Number(ev.data) + (this.ctx?.outputLatency || 0);
        };
        this.gain = this.ctx.createGain();
        this.gain.gain.value = this.muted ? 0 : this.volume;
        this.node.connect(this.gain);
        this.gain.connect(this.ctx.destination);
      }
      if (this.ctx.state === 'suspended') {
        await this.ctx.resume();
      }
      this.active = true;
      this.connectWs();
      return true;
    } catch (err) {
      console.warn('LiveAudioPlayer failed to start:', err);
      return false;
    }
  }

  private connectWs() {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    const ws = new WebSocket(socketAt('/ws/audio'));
    ws.binaryType = 'arraybuffer';
    ws.onmessage = (ev) => {
      if (this.node && ev.data instanceof ArrayBuffer) {
        this.node.port.postMessage(ev.data, [ev.data]);
      }
    };
    ws.onclose = () => {
      this.ws = null;
      if (this.active) {
        this.reconnectTimer = window.setTimeout(() => this.connectWs(), 1500);
      }
    };
    ws.onerror = () => ws.close();
    this.ws = ws;
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    if (this.gain) this.gain.gain.value = muted ? 0 : this.volume;
  }

  setVolume(vol: number) {
    this.volume = Math.max(0, Math.min(1.5, vol));
    if (this.gain && !this.muted) this.gain.gain.value = this.volume;
  }

  stop() {
    this.active = false;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
      this.node = null;
      this.gain = null;
    }
  }
}

export function formatClock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const s = Math.floor(seconds);
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, '0')}`;
}
