import React, { useEffect, useMemo, useRef } from 'react';
import type { DeckState, WaveData } from '../api/types';
import type { UiLang } from '../i18n';
import { partAt, partTitle, screenColor } from '../lib/parts';

interface WaveformCanvasProps {
  deck: DeckState;
  wave: WaveData | null;
  accent: string;
  lang: UiLang;
  onSeek: (seconds: number) => void;
}

function decodeBand(b64: string): Uint8Array {
  const bin = atob(b64);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return arr;
}

/** A part's colour as the waveform's three layers: deep for the bass, full for the middle, pale for the top. */
function shades(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  const rgb = [n >> 16, (n >> 8) & 255, n & 255];
  const mix = (to: number, share: number) => `rgb(${rgb.map((c) => Math.round(c + (to - c) * share)).join(',')})`;
  return { low: mix(8, 0.52), mid: hex, high: mix(255, 0.5) };
}
const BANDS = { low: 'rgba(37, 118, 255, 0.82)', mid: 'rgba(255, 152, 46, 0.78)', high: 'rgba(241, 246, 255, 0.88)' };

export const WaveformCanvas: React.FC<WaveformCanvasProps> = ({ deck, wave, accent, lang, onSeek }) => {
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
    ctx.fillStyle = '#090711';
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
          ? 'rgba(255,255,255,0.4)'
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
    const parts = deck.parts ?? [];
    const colors = parts.map((p) => shades(screenColor(p.label)));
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
      const paint = colors[partAt(parts, t)] ?? BANDS;

      if (lH > 0.5) {
        ctx.fillStyle = paint.low;
        ctx.fillRect(x, midY - lH, stepPx - 0.4, lH * 2);
      }
      if (mH > 0.5) {
        ctx.fillStyle = paint.mid;
        ctx.fillRect(x, midY - mH, stepPx - 0.4, mH * 2);
      }
      if (hH > 0.5) {
        ctx.fillStyle = paint.high;
        ctx.fillRect(x, midY - hH, stepPx - 0.4, hH * 2);
      }
    }

    // Where the song's parts begin: a line, a small flag and the name
    parts.forEach((part, i) => {
      if (part.at < tStart - 4 || part.at > tEnd) return;
      const sx = centerX + (part.at - pos) * pxPerSec;
      const label = partTitle(part, lang);
      ctx.font = '700 10px "Instrument Sans", system-ui, sans-serif';
      const width = ctx.measureText(label).width + 12;
      ctx.fillStyle = screenColor(part.label);
      ctx.fillRect(sx - 0.75, 0, 1.5, h);
      ctx.globalAlpha = i === partAt(parts, pos) || deck.leap?.part === i ? 1 : 0.82;
      ctx.beginPath();
      ctx.roundRect(sx, 0, width, 15, [0, 0, 6, 0]);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#0c0a14';
      ctx.fillText(label, sx + 5, 11);
    });

    // The bar line on which a pressed part will take over
    if (deck.leap && parts[deck.leap.part]) {
      const lx = centerX + (deck.leap.at - pos) * pxPerSec;
      ctx.fillStyle = 'rgba(8,6,14,0.72)';
      ctx.fillRect(lx, 0, Math.max(0, w - lx), h);
      ctx.fillStyle = screenColor(parts[deck.leap.part].label);
      ctx.fillRect(lx - 1, 0, 2, h);
      ctx.font = '700 11px "Instrument Sans", system-ui, sans-serif';
      ctx.fillText(`→ ${partTitle(parts[deck.leap.part], lang)}`, lx + 8, midY + 4);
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
    ctx.strokeStyle = '#ffffff';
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
  }, [deck, decoded, accent, lang]);

  // Overview: the whole song as bars, each part in its colour, a small flag where it begins
  useEffect(() => {
    const canvas = ovRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth || 600;
    const h = canvas.clientHeight || 40;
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

      const parts = deck.parts ?? [];
      const now = partAt(parts, deck.pos);
      const top = 7;
      const step = 3;
      for (let x = 0; x < w; x += step) {
        const i0 = Math.floor((x / w) * len);
        const i1 = Math.max(i0 + 1, Math.floor(((x + step) / w) * len));
        let peak = 0;
        let sum = [0, 0, 0];
        for (let i = i0; i < i1 && i < len; i++) {
          peak = Math.max(peak, low[i], mid[i], high[i]);
          sum = [sum[0] + low[i], sum[1] + mid[i], sum[2] + high[i]];
        }
        const [l, m, t] = sum.map((v) => v / (i1 - i0));
        const barH = Math.max(2, (peak / 255) * (h - top - 1));
        const at = partAt(parts, ((x + step / 2) / w) * deck.duration);
        ctx.fillStyle =
          at >= 0
            ? screenColor(parts[at].label)
            : `rgb(${Math.round(m * 0.9 + t * 0.4)},${Math.round(m * 0.55 + t * 0.6)},${Math.round(l * 0.95 + t * 0.5)})`;
        ctx.globalAlpha = (at >= 0 && at === now ? 1 : 0.62) * (x < playedX ? 0.5 : 1);
        ctx.beginPath();
        ctx.roundRect(x, top + (h - top - barH) / 2, step - 1, barH, 1);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      parts.forEach((part, i) => {
        const sx = (part.at / deck.duration) * w;
        const size = i === now ? 4.5 : 3.5;
        ctx.fillStyle = screenColor(part.label);
        ctx.fillRect(sx, 0, 1, i === now ? h : top);
        ctx.beginPath();
        ctx.moveTo(sx - size, 0);
        ctx.lineTo(sx + size, 0);
        ctx.lineTo(sx, size + 1);
        ctx.closePath();
        ctx.fill();
      });

      // Playhead marker
      ctx.fillStyle = '#ffffff';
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
        className="w-full h-[40px] block cursor-pointer border-t border-white/5 hover:brightness-110 transition"
      />
    </div>
  );
};
