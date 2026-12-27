import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Circle,
  Database,
  Disc3,
  Library,
  Sliders,
  Sparkles,
  Square,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { api, formatClock, LiveAudioPlayer } from './api/client';
import type { BoothState, WaveData } from './api/types';
import { BoothView } from './views/BoothView';
import { DataRepoView } from './views/DataRepoView';
import { LibraryView } from './views/LibraryView';
import { MixEditorView } from './views/MixEditorView';
import { PrepLabView } from './views/PrepLabView';

type Tab = 'booth' | 'library' | 'prep' | 'mixes' | 'repos';

export function App() {
  const [tab, setTab] = useState<Tab>('booth');
  const [state, setState] = useState<BoothState | null>(null);
  const [waves, setWaves] = useState<{ A: WaveData | null; B: WaveData | null }>({ A: null, B: null });
  const [proMode, setProMode] = useState(true);
  const [audioOn, setAudioOn] = useState(false);
  const [muted, setMuted] = useState(false);
  const [targetDeck, setTargetDeck] = useState<'A' | 'B' | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  const audioPlayerRef = useRef<LiveAudioPlayer | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 4200);
  }, []);

  const unlockAudio = useCallback(async () => {
    if (!audioPlayerRef.current) {
      audioPlayerRef.current = new LiveAudioPlayer();
    }
    const ok = await audioPlayerRef.current.start();
    if (ok) setAudioOn(true);
  }, []);

  // Auto-unlock WebAudio on the very first user gesture so sound works effortlessly
  useEffect(() => {
    const onFirstGesture = () => {
      unlockAudio();
      window.removeEventListener('pointerdown', onFirstGesture);
      window.removeEventListener('keydown', onFirstGesture);
    };
    window.addEventListener('pointerdown', onFirstGesture, { once: true });
    window.addEventListener('keydown', onFirstGesture, { once: true });
    return () => {
      window.removeEventListener('pointerdown', onFirstGesture);
      window.removeEventListener('keydown', onFirstGesture);
      audioPlayerRef.current?.stop();
    };
  }, [unlockAudio]);

  // Real-time WebSocket booth state stream (~15 Hz)
  useEffect(() => {
    let ws: WebSocket | null = null;
    let alive = true;
    let retryTimer: number | null = null;

    const connect = () => {
      if (!alive) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      ws = new WebSocket(`${proto}//${window.location.host}/ws/state`);
      ws.onmessage = (ev) => {
        try {
          const data = JSON.parse(ev.data) as BoothState;
          setState(data);
          if (data.notice) showToast(data.notice);
          if (data.decks?.A?.wave !== undefined || data.decks?.B?.wave !== undefined) {
            setWaves((prev) => ({
              A: data.decks.A.wave !== undefined ? data.decks.A.wave || null : prev.A,
              B: data.decks.B.wave !== undefined ? data.decks.B.wave || null : prev.B,
            }));
          }
        } catch {
          // ignore malformed frame
        }
      };
      ws.onclose = () => {
        if (alive) retryTimer = window.setTimeout(connect, 1200);
      };
      ws.onerror = () => ws?.close();
    };

    // Initial full state fetch
    api
      .getBoothState(true)
      .then((data) => {
        setState(data);
        setWaves({ A: data.decks.A.wave || null, B: data.decks.B.wave || null });
      })
      .catch(() => {});

    connect();
    return () => {
      alive = false;
      if (retryTimer) window.clearTimeout(retryTimer);
      ws?.close();
    };
  }, [showToast]);

  const sendCommand = useCallback(
    async (body: Record<string, unknown>) => {
      try {
        const next = await api.command(body);
        setState((prev) => ({ ...(prev || next), ...next }));
        if (next.notice) showToast(next.notice);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Command failed');
      }
    },
    [showToast],
  );

  // Import local files via native Electron file paths (zero copy) OR browser FormData upload
  const handleFilesSelected = useCallback(
    async (files: FileList | File[], opts?: { enqueue?: boolean; load_deck?: string }) => {
      const list = Array.from(files);
      if (!list.length) return;
      const nativePaths = list
        .map((f) => window.hoffleDesktop?.getFilePath?.(f) || (f as unknown as { path?: string }).path || null)
        .filter((p): p is string => Boolean(p));

      try {
        if (nativePaths.length === list.length) {
          const res = await api.importPaths(nativePaths, {
            enqueue: opts?.enqueue ?? true,
            load_deck: opts?.load_deck,
            auto_prep: true,
          });
          showToast(`Imported ${res.count} local track(s) directly from disk!`);
        } else {
          const res = await api.uploadAudioFiles(list, {
            enqueue: opts?.enqueue ?? true,
            load_deck: opts?.load_deck,
          });
          showToast(`Added ${res.count} audio file(s) to library & crate!`);
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'File import failed');
      }
    },
    [showToast],
  );

  const openAddFiles = async () => {
    if (window.hoffleDesktop?.openAudioFiles) {
      const paths = await window.hoffleDesktop.openAudioFiles();
      if (paths.length) {
        const res = await api.importPaths(paths, { enqueue: true, auto_prep: true });
        showToast(`Imported ${res.count} local track(s)!`);
      }
    } else {
      fileInputRef.current?.click();
    }
  };

  const toggleRecording = async () => {
    try {
      if (state?.recording?.recording) {
        const res = (await api.stopRecording()) as { stopped?: { filename?: string; path?: string } };
        showToast(`Recording saved: ${res.stopped?.path || 'recordings/'}`);
      } else {
        await api.startRecording();
        showToast('Live set recording started!');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Recording error');
    }
  };

  const toggleMute = async () => {
    if (!audioOn) {
      await unlockAudio();
      setMuted(false);
      audioPlayerRef.current?.setMuted(false);
      return;
    }
    const next = !muted;
    setMuted(next);
    audioPlayerRef.current?.setMuted(next);
  };

  // Global drag-and-drop handler for MP3 / FLAC / OGG / WAV files
  const onDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    if (e.dataTransfer.files?.length) {
      const loadDeck =
        tab === 'booth' && state && !state.decks.A.loaded
          ? 'A'
          : tab === 'booth' && state && !state.decks.B.loaded
            ? 'B'
            : undefined;
      await handleFilesSelected(e.dataTransfer.files, { enqueue: !loadDeck, load_deck: loadDeck });
    }
  };

  const navItems: Array<{ id: Tab; label: string; icon: React.ReactNode; badge?: number }> = [
    { id: 'booth', label: 'Live Booth', icon: <Disc3 className="w-4 h-4" /> },
    { id: 'library', label: 'Library', icon: <Library className="w-4 h-4" /> },
    {
      id: 'prep',
      label: 'Prep Lab',
      icon: <Sparkles className="w-4 h-4" />,
      badge: state?.prep?.counts?.queued || 0,
    },
    { id: 'mixes', label: 'Mix Editor', icon: <Sliders className="w-4 h-4" /> },
    { id: 'repos', label: 'Data Repos & Settings', icon: <Database className="w-4 h-4" /> },
  ];

  const isElectronMac = window.hoffleDesktop?.isElectron && window.hoffleDesktop?.platform === 'darwin';

  return (
    <div
      className="min-h-screen flex flex-col bg-[#07090d] text-slate-100"
      style={{
        backgroundImage:
          'radial-gradient(1200px 460px at 50% -180px, rgba(255,138,28,0.11), transparent 70%), radial-gradient(900px 400px at 85% -120px, rgba(34,211,238,0.08), transparent 70%)',
      }}
      onDragOver={(e) => {
        e.preventDefault();
        if (!dragging) setDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragging(false);
      }}
      onDrop={onDrop}
    >
      {/* Hidden browser file picker fallback */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept=".mp3,.flac,.ogg,.opus,.wav,.m4a,.aac,.aiff,.webm,audio/*"
        className="hidden"
        onChange={(e) => {
          if (e.target.files) handleFilesSelected(e.target.files);
          e.target.value = '';
        }}
      />

      {/* Top Studio Bar */}
      <header
        className={`sticky top-0 z-30 border-b border-white/10 bg-[#0b0e14]/90 backdrop-blur-xl px-4 py-2 flex items-center gap-3 flex-wrap titlebar-drag ${
          isElectronMac ? 'pl-20' : ''
        }`}
      >
        {/* Brand */}
        <div className="flex items-center gap-2 shrink-0 titlebar-no-drag">
          <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-amber-400 via-orange-500 to-rose-500 flex items-center justify-center shadow-[0_0_16px_rgba(255,138,28,0.45)]">
            <Disc3 className="w-4 h-4 text-slate-950" />
          </div>
          <div className="leading-none">
            <div className="text-xs font-black tracking-[0.16em] text-white">
              HOFFLE <span className="text-amber-400">AI DJ</span>
            </div>
            <div className="text-[9px] font-bold tracking-[0.22em] text-slate-500">LOCAL STUDIO</div>
          </div>
        </div>

        {/* Navigation Tabs */}
        <nav className="flex items-center gap-1 bg-black/40 border border-white/10 rounded-xl p-1 titlebar-no-drag overflow-x-auto">
          {navItems.map((item) => (
            <button
              key={item.id}
              onClick={() => setTab(item.id)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition ${
                tab === item.id
                  ? 'bg-white/12 text-white shadow-[inset_0_0_0_1px_rgba(255,255,255,0.12)]'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
              {item.badge ? (
                <span className="px-1.5 py-0.2 rounded-full bg-amber-500 text-slate-950 text-[10px] font-black">
                  {item.badge}
                </span>
              ) : null}
            </button>
          ))}
        </nav>

        <div className="flex-1" />

        {/* Right Utility Controls */}
        <div className="flex items-center gap-2 titlebar-no-drag">
          {/* Simple / Pro Mode */}
          <div className="hidden sm:flex items-center bg-black/40 border border-white/10 rounded-lg p-0.5 text-[10px] font-extrabold">
            <button
              onClick={() => setProMode(false)}
              className={`px-2 py-1 rounded ${!proMode ? 'bg-white/15 text-white' : 'text-slate-400'}`}
            >
              SIMPLE
            </button>
            <button
              onClick={() => setProMode(true)}
              className={`px-2 py-1 rounded ${proMode ? 'bg-white/15 text-white' : 'text-slate-400'}`}
            >
              PRO
            </button>
          </div>

          {/* Record Live Set Button */}
          <button
            onClick={toggleRecording}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-extrabold border transition ${
              state?.recording?.recording
                ? 'bg-rose-500/20 text-rose-300 border-rose-500/50 animate-pulse'
                : 'bg-white/5 hover:bg-white/10 text-slate-300 border-white/10'
            }`}
            title="Record live DJ mix to FLAC / WAV / MP3"
          >
            {state?.recording?.recording ? (
              <>
                <Square className="w-3 h-3 fill-current" />
                {formatClock(state.recording.seconds || 0)}
              </>
            ) : (
              <>
                <Circle className="w-3 h-3 fill-rose-500 text-rose-500" />
                REC
              </>
            )}
          </button>

          {/* Audio Output / Speaker Toggle */}
          <button
            onClick={toggleMute}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-extrabold border transition ${
              audioOn && !muted
                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                : 'bg-amber-500/20 text-amber-200 border-amber-400/40'
            }`}
            title="Toggle real-time 48 kHz studio audio playback"
          >
            {audioOn && !muted ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
            {!audioOn ? 'Enable Sound' : muted ? 'Muted' : 'Live Audio'}
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 p-3 sm:p-4 overflow-y-auto">
        {tab === 'booth' && state && (
          <BoothView
            state={state}
            waves={waves}
            proMode={proMode}
            onCmd={sendCommand}
            onUnlockAudio={unlockAudio}
            onOpenLibraryForDeck={(d) => {
              setTargetDeck(d);
              setTab('library');
            }}
            onAddFilesClick={openAddFiles}
            onNotice={showToast}
          />
        )}

        {tab === 'booth' && !state && (
          <div className="h-[60vh] flex flex-col items-center justify-center gap-3 text-slate-400">
            <Disc3 className="w-10 h-10 text-amber-400 animate-spin" />
            <div className="text-sm font-bold text-white">Connecting to Hoffle AI DJ Engine…</div>
          </div>
        )}

        {tab === 'library' && (
          <LibraryView
            booth={state}
            targetDeck={targetDeck}
            onClearTargetDeck={() => setTargetDeck(null)}
            onLoadDeck={(d, trackId) => {
              unlockAudio();
              sendCommand({ op: 'load_track', deck: d, track_id: trackId });
              setTargetDeck(null);
            }}
            onSwitchToBooth={() => setTab('booth')}
            onNotice={showToast}
            onAddFilesClick={openAddFiles}
          />
        )}

        {tab === 'prep' && <PrepLabView onNotice={showToast} />}

        {tab === 'mixes' && <MixEditorView state={state} onCmd={sendCommand} onNotice={showToast} />}

        {tab === 'repos' && <DataRepoView onNotice={showToast} />}
      </main>

      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-4 right-4 z-50 max-w-md px-4 py-2.5 rounded-xl bg-[#141925]/95 border border-amber-400/40 shadow-[0_12px_32px_rgba(0,0,0,0.75)] text-xs font-semibold text-white backdrop-blur-md">
          {toast}
        </div>
      )}

      {/* Global Drag & Drop Overlay */}
      {dragging && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-6 pointer-events-none">
          <div className="rounded-3xl border-2 border-dashed border-amber-400 bg-amber-500/10 px-12 py-10 text-center flex flex-col items-center gap-3">
            <Upload className="w-12 h-12 text-amber-400" />
            <div className="text-xl font-black text-white">Drop Audio Files to Mix Locally</div>
            <div className="text-xs text-amber-200">MP3 · FLAC · OGG · OPUS · WAV · M4A · AIFF</div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
