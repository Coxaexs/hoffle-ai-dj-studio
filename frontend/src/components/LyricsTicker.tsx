import React, { useEffect, useState } from 'react';
import { Mic, RefreshCw, Sparkles } from 'lucide-react';
import { api } from '../api/client';
import type { DeckState, LyricsDoc } from '../api/types';
import { SHARED } from '../lib/where';

interface LyricsTickerProps {
  deck: DeckState | null;
  onNotice?: (msg: string) => void;
}

export const LyricsTicker: React.FC<LyricsTickerProps> = ({ deck, onNotice }) => {
  const [doc, setDoc] = useState<LyricsDoc | null>(null);
  const [loading, setLoading] = useState(false);

  const trackId = deck?.track_id;

  useEffect(() => {
    let cancelled = false;
    if (!trackId) {
      setDoc(null);
      return;
    }
    api
      .getLyrics(trackId, { fetch: false })
      .then((res) => {
        if (!cancelled) setDoc(res);
      })
      .catch(() => {
        if (!cancelled) setDoc(null);
      });
    return () => {
      cancelled = true;
    };
  }, [trackId, deck?.has_lyrics]);

  const fetchLyrics = async (forceWhisper = false) => {
    if (!trackId) return;
    setLoading(true);
    try {
      const res = await api.getLyrics(trackId, { fetch: true, force_whisper: forceWhisper, refresh: true });
      setDoc(res);
      if (res.lines.length === 0) {
        onNotice?.('No lyrics found online. Try Whisper transcription (install Lyrics AI in Prep Lab).');
      } else {
        onNotice?.(`Loaded ${res.lines.length} synced lines (${res.source})`);
      }
    } catch (err) {
      onNotice?.(err instanceof Error ? err.message : 'Lyrics fetch failed');
    } finally {
      setLoading(false);
    }
  };

  const shift = async (delta: number) => {
    if (!trackId) return;
    try {
      const res = await api.shiftLyrics(trackId, delta);
      setDoc(res);
    } catch (err) {
      onNotice?.(err instanceof Error ? err.message : 'Offset update failed');
    }
  };

  if (!deck?.loaded) return null;

  const pos = deck.pos || 0;
  const timedLines = (doc?.lines || []).filter((l) => l.at !== null);
  let activeIdx = -1;
  for (let i = 0; i < timedLines.length; i++) {
    if ((timedLines[i].at ?? 0) <= pos + 0.08) activeIdx = i;
    else break;
  }
  const current = activeIdx >= 0 ? timedLines[activeIdx] : null;
  const next = activeIdx + 1 < timedLines.length ? timedLines[activeIdx + 1] : null;

  return (
    <div className="flex items-center gap-3 px-3 py-2 rounded-lg bg-[#080b11] border border-white/5 min-h-[44px]">
      <div className="flex items-center gap-1.5 shrink-0">
        <Mic className="w-3.5 h-3.5 text-pink-400" />
        <span className="text-[10px] font-bold tracking-widest uppercase text-slate-400">
          {doc?.word_timed ? 'WORD SYNC' : doc?.lines?.length ? 'LYRICS' : 'NO LYRICS'}
        </span>
      </div>

      <div className="flex-1 min-w-0 text-center overflow-hidden">
        {current ? (
          <div className="truncate">
            {current.words && current.words.length > 0 ? (
              <span className="text-sm font-semibold tracking-tight">
                {current.words.map((w, idx) => {
                  const s = w[0] ?? 0;
                  const e = w[1] ?? s + 0.3;
                  const sung = pos >= s;
                  const activeWord = pos >= s && pos <= e + 0.08;
                  return (
                    <span
                      key={idx}
                      className={`inline-block mr-1.5 transition-colors duration-75 ${
                        activeWord
                          ? 'text-amber-300 scale-[1.04]'
                          : sung
                            ? 'text-white'
                            : 'text-slate-500'
                      }`}
                    >
                      {w[2]}
                    </span>
                  );
                })}
              </span>
            ) : (
              <span className="text-sm font-semibold text-white">{current.text}</span>
            )}
            {next && <span className="ml-3 text-xs text-slate-500 hidden md:inline">{next.text}</span>}
          </div>
        ) : timedLines.length > 0 ? (
          <span className="text-xs text-slate-500 italic truncate block">
            ♪ {timedLines[0]?.text}
          </span>
        ) : (
          <span className="text-xs text-slate-500">
            {SHARED ? '♪' : 'Fetch free synced lyrics via LRCLIB or run local Whisper word timing'}
          </span>
        )}
      </div>

      {trackId && !SHARED && (
        <div className="flex items-center gap-1 shrink-0">
          {timedLines.length > 0 && (
            <>
              <button
                onClick={() => shift(-0.15)}
                className="px-1.5 py-0.5 text-[10px] font-mono rounded bg-white/5 hover:bg-white/10 text-slate-300"
                title="Shift lyrics earlier (-0.15s)"
              >
                -0.15s
              </button>
              <button
                onClick={() => shift(0.15)}
                className="px-1.5 py-0.5 text-[10px] font-mono rounded bg-white/5 hover:bg-white/10 text-slate-300"
                title="Shift lyrics later (+0.15s)"
              >
                +0.15s
              </button>
            </>
          )}
          <button
            onClick={() => fetchLyrics(false)}
            disabled={loading}
            className="flex items-center gap-1 px-2 py-1 text-[10px] font-bold rounded bg-white/5 hover:bg-white/10 text-slate-200 disabled:opacity-40"
            title="Fetch synced lyrics (LRCLIB / configured APIs)"
          >
            <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
            Sync
          </button>
          <button
            onClick={() => fetchLyrics(true)}
            disabled={loading}
            className="flex items-center gap-1 px-2 py-1 text-[10px] font-bold rounded bg-pink-500/15 hover:bg-pink-500/25 text-pink-300 border border-pink-500/30 disabled:opacity-40"
            title="Run local Whisper word-level transcription"
          >
            <Sparkles className="w-3 h-3" />
            Whisper
          </button>
        </div>
      )}
    </div>
  );
};
