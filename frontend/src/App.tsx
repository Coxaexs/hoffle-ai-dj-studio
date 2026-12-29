import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Circle,
  Database,
  Disc3,
  Keyboard,
  Library,
  Moon,
  Sliders,
  Sparkles,
  Square,
  Sun,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { api, formatClock, LiveAudioPlayer } from './api/client';
import type { BoothState, WaveData } from './api/types';
import { inWords } from './handsCopy';
import { UI_COPY, type UiLang } from './i18n';
import { SHARED, socketAt } from './lib/where';
import { BoothView } from './views/BoothView';
import { DataRepoView } from './views/DataRepoView';
import { LibraryView } from './views/LibraryView';
import { MixEditorView } from './views/MixEditorView';
import { PrepLabView } from './views/PrepLabView';

type Tab = 'booth' | 'library' | 'prep' | 'mixes' | 'repos';

const HoffleLogo: React.FC = () => (
  <svg viewBox="0 0 64 64" className="w-8 h-8 rounded-[9px] shadow-[0_3px_12px_-2px_rgba(106,77,219,0.65)] shrink-0">
    <defs>
      <linearGradient id="hoffle-mark-g" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#8b74f0" />
        <stop offset="100%" stopColor="#594797" />
      </linearGradient>
      <linearGradient id="hoffle-mark-ring" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#f59e6e" />
        <stop offset="100%" stopColor="#e9d5ff" />
      </linearGradient>
    </defs>
    <rect width="64" height="64" rx="15" fill="url(#hoffle-mark-g)" />
    <circle
      cx="32"
      cy="32"
      r="24"
      fill="none"
      stroke="url(#hoffle-mark-ring)"
      strokeWidth="2.4"
      strokeDasharray="105 45"
      opacity="0.88"
    />
    <path d="M21 19h6.2v9.2h9.6V19H43v26h-6.2V33.6h-9.6V45H21z" fill="#ffffff" />
  </svg>
);

export function App() {
  const [tab, setTab] = useState<Tab>('booth');
  const [state, setState] = useState<BoothState | null>(null);
  const [waves, setWaves] = useState<{ A: WaveData | null; B: WaveData | null }>({ A: null, B: null });
  const [proMode, setProMode] = useState(true);
  const [theme, setTheme] = useState<'dark' | 'light'>(() =>
    localStorage.getItem('hoffle-dj-theme') === 'light' ? 'light' : 'dark',
  );
  const [lang, setLang] = useState<UiLang>(() =>
    (localStorage.getItem('hoffle-dj-lang') || (SHARED ? document.documentElement.lang : 'en')) === 'tr' ? 'tr' : 'en',
  );
  const [audioOn, setAudioOn] = useState(false);
  const [muted, setMuted] = useState(false);
  const [targetDeck, setTargetDeck] = useState<'A' | 'B' | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);

  const audioPlayerRef = useRef<LiveAudioPlayer | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const t = UI_COPY[lang];

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('hoffle-dj-theme', theme);
  }, [theme]);

  useEffect(() => {
    localStorage.setItem('hoffle-dj-lang', lang);
  }, [lang]);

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
    let due = 0;

    const connect = () => {
      if (!alive) return;
      ws = new WebSocket(socketAt('/ws/state'));
      ws.onmessage = (ev) => {
        // Over the internet the sound is heard a little after it arrives: the picture waits for it.
        const player = audioPlayerRef.current;
        due = Math.max(due, performance.now() + (SHARED && player?.active ? player.delay * 1000 : 0));
        const wait = due - performance.now();
        if (wait > 8) window.setTimeout(() => alive && show(ev.data), wait);
        else show(ev.data);
      };
      ws.onclose = () => {
        if (alive) retryTimer = window.setTimeout(connect, 1200);
      };
      ws.onerror = () => ws?.close();
    };

    const show = (text: string) => {
      try {
        const data = JSON.parse(text) as BoothState;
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
        // In a shared booth what is shown keeps to what is heard: the stream brings this a moment later.
        if (!SHARED || !audioPlayerRef.current?.active) setState((prev) => ({ ...(prev || next), ...next }));
        if (next.notice) showToast(next.notice);
      } catch (err) {
        showToast(err instanceof Error ? inWords(err.message, lang) : 'Command failed');
      }
    },
    [showToast, lang],
  );

  const toggleRecording = useCallback(async () => {
    if (SHARED) return;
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
  }, [state?.recording?.recording, showToast]);

  // Global keyboard shortcuts (when not typing in an input)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === '?' || (e.key === '/' && e.shiftKey)) {
        e.preventDefault();
        setShowShortcuts((v) => !v);
      } else if (e.key === 'Escape') {
        setShowShortcuts(false);
      } else if (e.code === 'Space' && tab === 'booth' && state) {
        e.preventDefault();
        const anyPlaying = state.decks.A.playing || state.decks.B.playing;
        if (!anyPlaying && !state.paused) sendCommand({ op: 'start_set', mode: state.auto.mode });
        else sendCommand({ op: state.paused ? 'resume' : 'pause' });
      } else if (e.key.toLowerCase() === 'm' && tab === 'booth') {
        sendCommand({ op: 'skip' });
      } else if (e.key === '1' && tab === 'booth') {
        sendCommand({ op: 'play', deck: 'A' });
      } else if (e.key === '2' && tab === 'booth') {
        sendCommand({ op: 'play', deck: 'B' });
      } else if (e.key.toLowerCase() === 'r' && tab === 'booth') {
        toggleRecording();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [tab, state, sendCommand, toggleRecording]);

  const handleFilesSelected = useCallback(
    async (files: FileList | File[], opts?: { enqueue?: boolean; load_deck?: string }) => {
      const list = Array.from(files);
      if (!list.length || SHARED) return;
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
          showToast(`Imported ${res.count} local track(s) directly from disk`);
        } else {
          const res = await api.uploadAudioFiles(list, {
            enqueue: opts?.enqueue ?? true,
            load_deck: opts?.load_deck,
          });
          showToast(`Added ${res.count} audio file(s) to library & crate`);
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
        showToast(`Imported ${res.count} local track(s)`);
      }
    } else {
      fileInputRef.current?.click();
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
    { id: 'booth', label: t.tabs.booth, icon: <Disc3 className="w-4 h-4" /> },
    { id: 'library', label: t.tabs.library, icon: <Library className="w-4 h-4" /> },
    {
      id: 'prep',
      label: t.tabs.prep,
      icon: <Sparkles className="w-4 h-4" />,
      badge: state?.prep?.counts?.queued || 0,
    },
    { id: 'mixes', label: t.tabs.mixes, icon: <Sliders className="w-4 h-4" /> },
    { id: 'repos', label: t.tabs.repos, icon: <Database className="w-4 h-4" /> },
  ];

  const isElectronMac = window.hoffleDesktop?.isElectron && window.hoffleDesktop?.platform === 'darwin';

  return (
    <div
      className="min-h-screen flex flex-col bg-[var(--paper)] text-[var(--ink)]"
      style={{
        backgroundImage:
          theme === 'dark'
            ? 'radial-gradient(1100px 440px at 20% -180px, rgba(167,139,250,0.14), transparent 68%), radial-gradient(900px 400px at 82% -140px, rgba(245,158,110,0.10), transparent 68%)'
            : 'radial-gradient(1000px 400px at 25% -160px, rgba(106,77,219,0.08), transparent 68%)',
      }}
      onDragOver={(e) => {
        e.preventDefault();
        if (!dragging && !SHARED) setDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragging(false);
      }}
      onDrop={onDrop}
    >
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

      {/* Calm Hoffle Top Chrome */}
      <header
        className={`sticky top-0 z-30 border-b border-[var(--line)] bg-[var(--panel)]/90 backdrop-blur-xl px-4 py-2.5 flex items-center gap-3 flex-wrap titlebar-drag ${
          isElectronMac ? 'pl-20' : ''
        }`}
      >
        {/* Hoffle Wordmark */}
        <div className="flex items-center gap-2.5 shrink-0 titlebar-no-drag">
          <HoffleLogo />
          <div className="leading-tight">
            <div className="font-display text-[15px] font-semibold tracking-tight text-[var(--ink)]">
              Hoffle <span className="text-[var(--violet)]">AI DJ</span>
            </div>
            <div className="text-[10px] font-medium text-[var(--muted)]">{SHARED ? t.header.shared : 'Local Studio'}</div>
          </div>
        </div>

        {/* Navigation Segmented Pill */}
        {!SHARED && (
        <nav className="flex items-center gap-1 bg-[var(--rail-bg)]/70 border border-[var(--line)] rounded-xl p-1 titlebar-no-drag overflow-x-auto">
          {navItems.map((item) => (
            <button
              key={item.id}
              onClick={() => setTab(item.id)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap ${
                tab === item.id
                  ? 'bg-[var(--violet-soft)] text-[var(--ink)] shadow-[inset_0_0_0_1px_rgba(167,139,250,0.35)]'
                  : 'text-[var(--muted)] hover:text-[var(--ink)]'
              }`}
            >
              <span className={tab === item.id ? 'text-[var(--violet)]' : ''}>{item.icon}</span>
              <span>{item.label}</span>
              {item.badge ? (
                <span className="px-1.5 py-0.2 rounded-full bg-[var(--coral)] text-[#16131f] text-[10px] font-bold">
                  {item.badge}
                </span>
              ) : null}
            </button>
          ))}
        </nav>
        )}

        <div className="flex-1" />

        {/* Right Controls: Simple/Pro, EN/TR, Theme, Shortcuts, Rec, Live Audio */}
        <div className="flex items-center gap-1.5 titlebar-no-drag">
          <div className="hidden md:flex items-center bg-[var(--rail-bg)]/70 border border-[var(--line)] rounded-lg p-0.5 text-[11px] font-semibold">
            <button
              onClick={() => setProMode(false)}
              className={`px-2 py-1 rounded-md ${!proMode ? 'bg-[var(--surface)] text-[var(--ink)] shadow-sm' : 'text-[var(--muted)]'}`}
            >
              {t.header.simple}
            </button>
            <button
              onClick={() => setProMode(true)}
              className={`px-2 py-1 rounded-md ${proMode ? 'bg-[var(--surface)] text-[var(--ink)] shadow-sm' : 'text-[var(--muted)]'}`}
            >
              {t.header.pro}
            </button>
          </div>

          <button
            onClick={() => setLang((l) => (l === 'en' ? 'tr' : 'en'))}
            className="px-2 py-1.5 rounded-lg border border-[var(--line)] bg-[var(--surface)]/70 hover:bg-[var(--surface)] text-[11px] font-bold text-[var(--muted)] hover:text-[var(--ink)]"
            title="Switch English / Türkçe"
          >
            {lang.toUpperCase()}
          </button>

          <button
            onClick={() => setTheme((th) => (th === 'dark' ? 'light' : 'dark'))}
            className="p-1.5 rounded-lg border border-[var(--line)] bg-[var(--surface)]/70 hover:bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--ink)]"
            title="Switch Hoffle Cozy Dark / Warm Light"
          >
            {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
          </button>

          <button
            onClick={() => setShowShortcuts(true)}
            className="hidden sm:flex p-1.5 rounded-lg border border-[var(--line)] bg-[var(--surface)]/70 hover:bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--ink)]"
            title={`${t.header.shortcuts} (?)`}
          >
            <Keyboard className="w-3.5 h-3.5" />
          </button>

          {!SHARED && (
          <button
            onClick={toggleRecording}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-bold border ${
              state?.recording?.recording
                ? 'bg-rose-500/20 text-[var(--rose)] border-rose-500/50 animate-pulse'
                : 'bg-[var(--surface)]/80 hover:bg-[var(--surface)] text-[var(--ink-2)] border-[var(--line)]'
            }`}
            title="Record live DJ mix to FLAC / WAV / MP3 (R)"
          >
            {state?.recording?.recording ? (
              <>
                <Square className="w-3 h-3 fill-current" />
                {formatClock(state.recording.seconds || 0)}
              </>
            ) : (
              <>
                <Circle className="w-2.5 h-2.5 fill-rose-500 text-rose-500" />
                {t.header.rec}
              </>
            )}
          </button>
          )}

          <button
            onClick={toggleMute}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border ${
              audioOn && !muted
                ? 'bg-emerald-500/15 text-[var(--mint)] border-emerald-500/35'
                : 'bg-[var(--violet-fill)] text-white border-transparent hover:bg-[var(--violet-hover)]'
            }`}
            title="Toggle real-time 48 kHz studio audio playback"
          >
            {audioOn && !muted ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
            {!audioOn ? t.header.enableSound : muted ? t.header.muted : t.header.liveAudio}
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
            lang={lang}
            onCmd={sendCommand}
            onUnlockAudio={unlockAudio}
            onOpenLibraryForDeck={(d) => {
              setTargetDeck(d);
              setTab('library');
            }}
            onOpenRepos={() => setTab('repos')}
            onAddFilesClick={openAddFiles}
            onNotice={showToast}
          />
        )}

        {tab === 'booth' && !state && (
          <div className="h-[60vh] flex flex-col items-center justify-center gap-3 text-[var(--muted)]">
            <Disc3 className="w-10 h-10 text-[var(--violet)] animate-spin" />
            <div className="font-display text-lg text-[var(--ink)]">Warming up Hoffle AI DJ…</div>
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
        <div className="fixed bottom-4 right-4 z-50 max-w-md px-4 py-2.5 rounded-2xl bg-[var(--surface)] border border-[var(--violet)]/40 shadow-[var(--shadow-lg)] text-xs font-semibold text-[var(--ink)] backdrop-blur-md">
          {toast}
        </div>
      )}

      {/* Keyboard Shortcuts Modal */}
      {showShortcuts && (
        <div
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowShortcuts(false)}
        >
          <div
            className="studio-panel rounded-2xl p-5 max-w-sm w-full flex flex-col gap-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-semibold text-[var(--ink)]">{t.header.shortcuts}</h3>
              <button onClick={() => setShowShortcuts(false)} className="text-[var(--muted)] hover:text-[var(--ink)]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2 text-xs">
              {[
                ['Space', 'Start / Pause / Resume AI Set'],
                ['M', 'Mix Now (beat-matched transition)'],
                ['1 / 2', 'Play / Pause Deck A or Deck B'],
                ['R', 'Start / Stop live FLAC/WAV/MP3 recording'],
                ['?', 'Show / hide this panel'],
              ].map(([k, desc]) => (
                <div key={k} className="flex items-center justify-between py-1 border-b border-[var(--line)] last:border-0">
                  <span className="text-[var(--ink-2)]">{desc}</span>
                  <kbd className="px-2 py-0.5 rounded-md bg-[var(--panel)] border border-[var(--line-strong)] font-mono text-[11px] text-[var(--violet)]">
                    {k}
                  </kbd>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Global Drag & Drop Overlay */}
      {dragging && (
        <div className="fixed inset-0 z-50 bg-[#0f0d18]/85 backdrop-blur-sm flex items-center justify-center p-6 pointer-events-none">
          <div className="rounded-3xl border-2 border-dashed border-[var(--violet)] bg-[var(--violet-soft)] px-12 py-10 text-center flex flex-col items-center gap-3">
            <Upload className="w-12 h-12 text-[var(--violet)]" />
            <div className="font-display text-2xl font-semibold text-white">{t.header.dropTitle}</div>
            <div className="text-xs font-mono text-[#c4b5fd]">{t.header.dropSub}</div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
