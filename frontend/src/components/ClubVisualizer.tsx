import React from 'react';
import type { LightFrame } from '../api/types';

interface ClubVisualizerProps {
  lights: LightFrame;
  active: boolean;
}

export const ClubVisualizer: React.FC<ClubVisualizerProps> = ({ lights, active }) => {
  const bands = [
    { key: 'kick', label: 'KICK', val: lights.kick || 0, color: '#ff3d5a' },
    { key: 'bass', label: 'BASS', val: lights.bass || 0, color: '#2576ff' },
    { key: 'snare', label: 'SNARE', val: lights.snare || 0, color: '#facc15' },
    { key: 'vocals', label: 'VOCAL', val: lights.vocals || 0, color: '#ec4899' },
    { key: 'melody', label: 'MELODY', val: lights.melody || 0, color: '#22d3ee' },
  ];

  return (
    <div className="relative h-7 w-full rounded-lg bg-[#05070b] border border-white/5 overflow-hidden flex items-center px-3 gap-3">
      {/* Ambient reactive glow */}
      <div
        className="pointer-events-none absolute inset-0 transition-opacity duration-150"
        style={{
          opacity: active ? Math.min(0.45, 0.1 + lights.level * 0.35) : 0.04,
          background: `radial-gradient(circle at 20% 50%, rgba(255,61,90,${lights.kick}), transparent 50%),
                       radial-gradient(circle at 50% 50%, rgba(236,72,153,${lights.vocals}), transparent 55%),
                       radial-gradient(circle at 80% 50%, rgba(34,211,238,${lights.melody}), transparent 50%)`,
        }}
      />
      <div className="relative z-10 flex items-center gap-1.5 shrink-0">
        <span
          className="w-2 h-2 rounded-full transition-transform duration-75"
          style={{
            background: active ? '#ff8a1c' : '#334155',
            transform: `scale(${1 + lights.kick * 0.6})`,
            boxShadow: active ? `0 0 ${6 + lights.kick * 12}px #ff8a1c` : 'none',
          }}
        />
        <span className="text-[10px] font-bold tracking-widest uppercase text-slate-400">
          {lights.stems ? 'STEM LIGHTS' : 'CLUB REACT'}
        </span>
      </div>

      <div className="relative z-10 flex-1 grid grid-cols-5 gap-2 items-center">
        {bands.map((b) => (
          <div key={b.key} className="flex items-center gap-1.5">
            <span className="text-[9px] font-bold tracking-wider text-slate-500 w-10 hidden sm:inline">{b.label}</span>
            <div className="flex-1 h-1.5 rounded-full bg-white/5 overflow-hidden">
              <div
                className="h-full rounded-full transition-[width] duration-75"
                style={{
                  width: `${Math.min(100, Math.round(b.val * 100))}%`,
                  background: b.color,
                  boxShadow: b.val > 0.3 ? `0 0 8px ${b.color}` : 'none',
                }}
              />
            </div>
          </div>
        ))}
      </div>

      <span className="relative z-10 text-[10px] font-mono tabular-nums text-slate-400 shrink-0">
        {lights.bpm ? `${lights.bpm.toFixed(1)} BPM` : '—'}
      </span>
    </div>
  );
};
