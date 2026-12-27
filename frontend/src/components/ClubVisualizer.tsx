import React from 'react';
import type { LightFrame } from '../api/types';

interface ClubVisualizerProps {
  lights: LightFrame;
  active: boolean;
}

export const ClubVisualizer: React.FC<ClubVisualizerProps> = ({ lights, active }) => {
  const bands = [
    { key: 'kick', label: 'Kick', val: lights.kick || 0, color: '#f59e6e' },
    { key: 'bass', label: 'Bass', val: lights.bass || 0, color: '#7c5cbf' },
    { key: 'snare', label: 'Snare', val: lights.snare || 0, color: '#fbbf24' },
    { key: 'vocals', label: 'Vocal', val: lights.vocals || 0, color: '#f472b6' },
    { key: 'melody', label: 'Melody', val: lights.melody || 0, color: '#a78bfa' },
  ];

  return (
    <div className="relative h-7 w-full rounded-lg bg-[#090711] border border-white/5 overflow-hidden flex items-center px-3 gap-3">
      <div
        className="pointer-events-none absolute inset-0 transition-opacity duration-150"
        style={{
          opacity: active ? Math.min(0.5, 0.12 + lights.level * 0.38) : 0.05,
          background: `radial-gradient(circle at 20% 50%, rgba(245,158,110,${lights.kick}), transparent 50%),
                       radial-gradient(circle at 50% 50%, rgba(244,114,182,${lights.vocals}), transparent 55%),
                       radial-gradient(circle at 80% 50%, rgba(167,139,250,${lights.melody}), transparent 50%)`,
        }}
      />
      <div className="relative z-10 flex items-center gap-2 shrink-0">
        <span
          className="w-2 h-2 rounded-full transition-transform duration-75"
          style={{
            background: active ? '#a78bfa' : '#4b4466',
            transform: `scale(${1 + lights.kick * 0.6})`,
            boxShadow: active ? `0 0 ${6 + lights.kick * 14}px #a78bfa` : 'none',
          }}
        />
        <span className="text-[11px] font-semibold text-[#9d95bc]">
          {lights.stems ? 'Stem Lights' : 'Club React'}
        </span>
      </div>

      <div className="relative z-10 flex-1 grid grid-cols-5 gap-2.5 items-center">
        {bands.map((b) => (
          <div key={b.key} className="flex items-center gap-1.5">
            <span className="text-[10px] font-medium text-[#8f89a7] w-10 hidden sm:inline">{b.label}</span>
            <div className="flex-1 h-1.5 rounded-full bg-white/8 overflow-hidden">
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

      <span className="relative z-10 text-[11px] font-mono tabular-nums text-[#c4b5fd] shrink-0">
        {lights.bpm ? `${lights.bpm.toFixed(1)} BPM` : '—'}
      </span>
    </div>
  );
};
