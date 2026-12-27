import React, { useEffect, useMemo, useRef } from 'react';
import type { DeckState, WaveData } from '../api/types';

interface WaveformCanvasProps {
  deck: DeckState;
  wave: WaveData | null;
  accent: string;
  onSeek: (seconds: number) => void;
}

function decodeBand(b64: string): Uint8Array {
  const bin = atob(b64);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return arr;
}

const SECTION_COLORS: Record<string, string> = {
  intro: '#64748b',
  verse: '#38bdf8',
  chorus: '#ff8a1c',
  drop: '#ff3d5a',
  bridge: '#a855f7',
  solo: '#facc15',
  outro: '#475569',
  break: '#2dd4bf',
  instrumental: '#818cf8',
};

export const WaveformCanvas: React.FC<WaveformCanvasProps> = ({ deck, wave, accent, onSeek }) => {
  const mainRef = useRef<HTMLCanvasElement | null>(null);
  const ovRef = useRef<HTMLCanvasElement | null>(null);

  const decoded = useMemo(() => {
    if (!wave?.low || !wave?.mid || !wave?.high) return null;
    try {
      return {
        low: decodeBand(wave.low),
        mid: decodeBand(wave.mid),
        high: decodeBand(wave.high),
        rate: wave.rate || 20,
      };
    } catch {
      return null;
    }
  }, [wave]);

  // Render scrolling 3-band RGB waveform + beatgrid + sections + loop
  useEffect(() => {
    const canvas = mainRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth || 600;
    const h = canvas.clientHeight || 74;
    if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.fillStyle = '#05070b';
    ctx.fillRect(0, 0, w, h);

    const midY = h / 2;
    const windowSec = 14; // visible time window
    const pxPerSec = w / windowSec;
    const centerX = w * 0.34; // playhead positioned like Rekordbox/CDJ

    // Horizontal center hairline
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.beginPath();
    ctx.moveTo(0, midY);
    ctx.lineTo(w, midY);
    ctx.stroke();

    if (!deck.loaded || !decoded) {
      ctx.fillStyle = 'rgba(148,163,184,0.35)';
      ctx.font = '600 11px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(
        deck.loading ? `Loading ${deck.loading}…` : `Deck ${deck.name} — Drop MP3 / FLAC / OGG / WAV or pick from Library`,
        w / 2,
        midY + 4,
      );
      ctx.restore();
      return;
    }

    const pos = deck.pos || 0;
    const tStart = pos - centerX / pxPerSec;
    const tEnd = pos + (w - centerX) / pxPerSec;

    // Loop region highlight
    if (deck.loop && deck.loop.in !== null && deck.loop.out !== null) {
      const lx0 = centerX + (deck.loop.in - pos) * pxPerSec;
      const lx1 = centerX + (deck.loop.out - pos) * pxPerSec;
      ctx.fillStyle = deck.loop.on ? 'rgba(255,138,28,0.22)' : 'rgba(255,138,28,0.08)';
      ctx.fillRect(lx0, 0, Math.max(2, lx1 - lx0), h);
      ctx.strokeStyle = deck.loop.on ? '#ff8a1c' : 'rgba(255,138,28,0.45)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(lx0, 0.5, Math.max(2, lx1 - lx0), h - 1);
    }

    // Section markers from AI Brain / All-In-One
    if (deck.sections && deck.sections.length > 0) {
      for (const sec of deck.sections) {
        if (sec.at < tStart - 2 || sec.at > tEnd + 2) continue;
        const sx = centerX + (sec.at - pos) * pxPerSec;
        const col = SECTION_COLORS[sec.label] || '#94a3b8';
        ctx.strokeStyle = `${col}66`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(sx, 0);
        ctx.lineTo(sx, h);
        ctx.stroke();
        ctx.fillStyle = col;
        ctx.font = '700 9px Inter, system-ui, sans-serif';
        ctx.fillText(sec.label.toUpperCase(), sx + 3, 10);
      }
    }

    // Beat grid & bar lines
    if (deck.bpm && deck.bpm > 20) {
      const beatS = 60 / deck.bpm;
      const firstBeat = deck.first_beat || 0;
      const b0 = Math.floor((tStart - firstBeat) / beatS);
      const b1 = Math.ceil((tEnd - firstBeat) / beatS);
      for (let b = b0; b <= b1; b++) {
        const bt = firstBeat + b * beatS;
        if (bt < 0 || bt > deck.duration) continue;
        const bx = centerX + (bt - pos) * pxPerSec;
        const isBar = ((b % 4) + 4) % 4 === 0;
        const isPhrase = ((b % 32) + 32) % 32 === 0;
        ctx.strokeStyle = isPhrase
          ? 'rgba(255,138,28,0.55)'
          : isBar
            ? 'rgba(255,255,255,0.22)'
            : 'rgba(255,255,255,0.07)';
        ctx.lineWidth = isPhrase ? 1.4 : 1;
        ctx.beginPath();
        ctx.moveTo(bx, 0);
        ctx.lineTo(bx, h);
        ctx.stroke();
      }
    }

    // 3-band RGB waveform bars
    const { low, mid, high, rate } = decoded;
    const stepPx = 2;
    const maxAmp = h * 0.44;
    for (let x = 0; x < w; x += stepPx) {
      const t = pos + (x - centerX) / pxPerSec;
      if (t < 0 || t > deck.duration) continue;
      const idx = Math.floor(t * rate);
      if (idx < 0 || idx >= low.length) continue;

      const lv = low[idx] / 255;
      const mv = mid[idx] / 255;
      const hv = high[idx] / 255;

      const lH = lv * maxAmp;
      const mH = mv * maxAmp * 0.85;
      const hH = hv * maxAmp * 0.58;

      if (lH > 0.5) {
        ctx.fillStyle = 'rgba(37, 118, 255, 0.82)';
        ctx.fillRect(x, midY - lH, stepPx - 0.4, lH * 2);
      }
      if (mH > 0.5) {
        ctx.fillStyle = 'rgba(255, 152, 46, 0.78)';
        ctx.fillRect(x, midY - mH, stepPx - 0.4, mH * 2);
      }
      if (hH > 0.5) {
        ctx.fillStyle = 'rgba(241, 246, 255, 0.88)';
        ctx.fillRect(x, midY - hH, stepPx - 0.4, hH * 2);
      }
    }

    // Hotcues
    const cueColors = ['#2fe07a', '#38bdf8', '#f59e0b', '#ec4899', '#a855f7', '#ef4444', '#14b8a6', '#eab308'];
    (deck.hotcues || []).forEach((ct, i) => {
      if (ct === null || ct < tStart || ct > tEnd) return;
      const cx = centerX + (ct - pos) * pxPerSec;
      ctx.strokeStyle = cueColors[i % cueColors.length];
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(cx, 0);
      ctx.lineTo(cx, h);
      ctx.stroke();
      ctx.fillStyle = cueColors[i % cueColors.length];
      ctx.fillRect(cx, h - 13, 12, 12);
      ctx.fillStyle = '#040609';
      ctx.font = '800 9px Inter, sans-serif';
      ctx.fillText(String(i + 1), cx + 3, h - 4);
    });

    // Playhead needle
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(centerX, 0);
    ctx.lineTo(centerX, h);
    ctx.stroke();
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.moveTo(centerX - 5, 0);
    ctx.lineTo(centerX + 5, 0);
    ctx.lineTo(centerX, 6);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }, [deck, decoded, accent]);

  // Overview full-track waveform bar
  useEffect(() => {
    const canvas = ovRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth || 600;
    const h = canvas.clientHeight || 22;
    if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.fillStyle = '#090c12';
    ctx.fillRect(0, 0, w, h);

    if (deck.loaded && decoded && deck.duration > 0) {
      const { low, mid, high } = decoded;
      const len = low.length;
      const playedX = (deck.pos / deck.duration) * w;

      for (let x = 0; x < w; x++) {
        const i = Math.floor((x / w) * len);
        const amp = Math.max(low[i], mid[i], high[i]) / 255;
        const barH = Math.max(1, amp * (h - 4));
        const r = Math.min(255, Math.round(mid[i] * 0.9 + high[i] * 0.4));
        const g = Math.min(255, Math.round(mid[i] * 0.55 + high[i] * 0.6));
        const b = Math.min(255, Math.round(low[i] * 0.95 + high[i] * 0.5));
        ctx.fillStyle = x < playedX ? `rgba(${r},${g},${b},0.35)` : `rgba(${r},${g},${b},0.85)`;
        ctx.fillRect(x, h - barH - 1, 1, barH);
      }

      // Section ticks on overview
      if (deck.sections) {
        for (const sec of deck.sections) {
          const sx = (sec.at / deck.duration) * w;
          ctx.fillStyle = SECTION_COLORS[sec.label] || '#94a3b8';
          ctx.fillRect(sx, 0, 2, 4);
        }
      }

      // Playhead marker
      ctx.fillStyle = accent;
      ctx.fillRect(playedX - 1, 0, 2, h);
    }
    ctx.restore();
  }, [deck, decoded, accent]);

  const handleOverviewClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!deck.loaded || !deck.duration) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    onSeek(frac * deck.duration);
  };

  return (
    <div className="flex flex-col w-full overflow-hidden">
      <canvas ref={mainRef} className="w-full h-[74px] block" />
      <canvas
        ref={ovRef}
        onClick={handleOverviewClick}
        title="Click anywhere to seek"
        className="w-full h-[22px] block cursor-pointer border-t border-white/5 hover:brightness-110 transition"
      />
    </div>
  );
};
