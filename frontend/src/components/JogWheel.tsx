import React, { useRef } from 'react';
import { Disc3 } from 'lucide-react';
import type { DeckState } from '../api/types';
import { at } from '../lib/where';

interface JogWheelProps {
  deck: DeckState;
  accent: string;
  onScratch: (speed: number | null) => void;
  onBend: (amount: number) => void;
}

export const JogWheel: React.FC<JogWheelProps> = ({ deck, accent, onScratch, onBend }) => {
  const dragRef = useRef<{ lastAngle: number; lastTime: number; isScratch: boolean } | null>(null);

  // 33.3 RPM vinyl rotation angle derived from track position
  const rotationDeg = ((deck.pos || 0) * 200) % 360;
  const progress = deck.duration > 0 ? Math.max(0, Math.min(1, deck.pos / deck.duration)) : 0;

  const angleOf = (el: HTMLElement, clientX: number, clientY: number) => {
    const r = el.getBoundingClientRect();
    return Math.atan2(clientY - (r.top + r.height / 2), clientX - (r.left + r.width / 2));
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!deck.loaded) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const rect = e.currentTarget.getBoundingClientRect();
    const dx = e.clientX - (rect.left + rect.width / 2);
    const dy = e.clientY - (rect.top + rect.height / 2);
    const dist = Math.hypot(dx, dy) / (rect.width / 2);
    const isScratch = deck.vinyl && dist < 0.78;
    dragRef.current = {
      lastAngle: angleOf(e.currentTarget, e.clientX, e.clientY),
      lastTime: performance.now(),
      isScratch,
    };
    if (isScratch) onScratch(0);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    const now = performance.now();
    const dt = Math.max(8, now - dragRef.current.lastTime) / 1000;
    const a = angleOf(e.currentTarget, e.clientX, e.clientY);
    let da = a - dragRef.current.lastAngle;
    if (da > Math.PI) da -= 2 * Math.PI;
    if (da < -Math.PI) da += 2 * Math.PI;
    dragRef.current.lastAngle = a;
    dragRef.current.lastTime = now;

    if (dragRef.current.isScratch) {
      const speed = Math.max(-6, Math.min(6, (da / dt) * 0.45));
      onScratch(Number(speed.toFixed(2)));
    } else {
      const bend = Math.max(-1, Math.min(1, da * 6));
      onBend(Number(bend.toFixed(2)));
    }
  };

  const onPointerUp = () => {
    if (!dragRef.current) return;
    const wasScratch = dragRef.current.isScratch;
    dragRef.current = null;
    if (wasScratch) onScratch(null);
    else onBend(0);
  };

  return (
    <div className="relative flex items-center justify-center p-2 select-none touch-none">
      {/* Conic progress ring */}
      <div
        className="relative w-[178px] h-[178px] sm:w-[196px] sm:h-[196px] rounded-full p-[5px] shadow-[0_14px_34px_rgba(0,0,0,0.8)] cursor-grab active:cursor-grabbing"
        style={{
          background: `conic-gradient(${accent} ${progress * 360}deg, rgba(255,255,255,0.08) 0deg)`,
        }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        title="Drag center to scratch (Vinyl), outer rim to pitch-bend"
      >
        {/* Platter body */}
        <div className="relative w-full h-full rounded-full bg-[#0c0f15] border-2 border-black overflow-hidden">
          {/* Rotating vinyl grooves + marker */}
          <div
            className="absolute inset-2 rounded-full border border-white/10 shadow-inner"
            style={{
              transform: `rotate(${rotationDeg}deg)`,
              background:
                'repeating-radial-gradient(circle at center, #181c24 0px, #181c24 2px, #11141a 2px, #11141a 5px)',
            }}
          >
            <div
              className="absolute left-1/2 top-1.5 w-1 h-4 -ml-0.5 rounded-full shadow"
              style={{ background: accent, boxShadow: `0 0 8px ${accent}` }}
            />
          </div>

          {/* Center album art hub */}
          <div
            className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[46%] h-[46%] rounded-full overflow-hidden bg-[#0a0c10] flex items-center justify-center"
            style={{
              boxShadow: `0 0 0 3px #05070a, 0 0 0 5px ${deck.playing ? accent : 'rgba(255,255,255,0.12)'}, 0 0 22px ${
                deck.playing ? accent + '66' : 'transparent'
              }`,
            }}
          >
            {deck.thumbnail ? (
              <img
                src={at(deck.thumbnail)}
                alt={deck.title || ''}
                className="w-full h-full object-cover"
                style={{ transform: `rotate(${rotationDeg}deg)` }}
                draggable={false}
              />
            ) : (
              <div className="flex flex-col items-center justify-center text-slate-400">
                <Disc3 className={`w-6 h-6 ${deck.playing ? 'animate-spin' : ''}`} style={{ color: accent }} />
                <span className="text-[11px] font-black tracking-widest mt-0.5">{deck.name}</span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
