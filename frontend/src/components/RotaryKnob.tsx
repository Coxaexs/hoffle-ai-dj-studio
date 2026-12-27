import React, { useRef } from 'react';

interface RotaryKnobProps {
  label: string;
  value: number;
  min: number;
  max: number;
  defaultValue?: number;
  color?: string;
  formatValue?: (v: number) => string;
  onChange: (v: number) => void;
  size?: number;
  bipolar?: boolean;
}

export const RotaryKnob: React.FC<RotaryKnobProps> = ({
  label,
  value,
  min,
  max,
  defaultValue = 0,
  color = '#22d3ee',
  formatValue,
  onChange,
  size = 46,
  bipolar = true,
}) => {
  const dragRef = useRef<{ y: number; startVal: number } | null>(null);

  const norm = Math.max(0, Math.min(1, (value - min) / (max - min)));
  const startAngle = -135;
  const endAngle = 135;
  const angle = startAngle + norm * (endAngle - startAngle);
  const zeroNorm = Math.max(0, Math.min(1, (defaultValue - min) / (max - min)));
  const zeroAngle = startAngle + zeroNorm * (endAngle - startAngle);

  const polarToCartesian = (cx: number, cy: number, r: number, deg: number) => {
    const rad = ((deg - 90) * Math.PI) / 180;
    return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
  };

  const describeArc = (cx: number, cy: number, r: number, a0: number, a1: number) => {
    if (Math.abs(a1 - a0) < 0.5) return '';
    const lo = Math.min(a0, a1);
    const hi = Math.max(a0, a1);
    const s = polarToCartesian(cx, cy, r, lo);
    const e = polarToCartesian(cx, cy, r, hi);
    const largeArc = hi - lo > 180 ? 1 : 0;
    return `M ${s.x} ${s.y} A ${r} ${r} 0 ${largeArc} 1 ${e.x} ${e.y}`;
  };

  const onPointerDown = (e: React.PointerEvent) => {
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragRef.current = { y: e.clientY, startVal: value };
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!dragRef.current) return;
    const dy = dragRef.current.y - e.clientY;
    const sensitivity = e.shiftKey ? 350 : 130;
    const next = Math.max(min, Math.min(max, dragRef.current.startVal + (dy / sensitivity) * (max - min)));
    onChange(Number(next.toFixed(2)));
  };

  const onPointerUp = () => {
    dragRef.current = null;
  };

  const isKilled = value <= min + 0.5 && min < -10;
  const activeColor = isKilled ? '#ff3d5a' : color;
  const pointer = polarToCartesian(24, 24, 13, angle);

  return (
    <div
      className="flex flex-col items-center select-none touch-none cursor-ns-resize group"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onDoubleClick={() => onChange(defaultValue)}
      title={`${label}: drag up/down, double-click to reset`}
    >
      <svg width={size} height={size} viewBox="0 0 48 48" className="overflow-visible">
        <defs>
          <radialGradient id={`knob-grad-${label}`} cx="35%" cy="30%" r="70%">
            <stop offset="0%" stopColor="#3b4252" />
            <stop offset="100%" stopColor="#12151c" />
          </radialGradient>
        </defs>
        <path
          d={describeArc(24, 24, 20, startAngle, endAngle)}
          fill="none"
          stroke="rgba(255,255,255,0.1)"
          strokeWidth={3}
          strokeLinecap="round"
        />
        <path
          d={describeArc(24, 24, 20, bipolar ? zeroAngle : startAngle, angle)}
          fill="none"
          stroke={activeColor}
          strokeWidth={3}
          strokeLinecap="round"
        />
        <circle
          cx={24}
          cy={24}
          r={15}
          fill={`url(#knob-grad-${label})`}
          stroke="#05070a"
          strokeWidth={1.6}
          className="group-hover:stroke-slate-500 transition-colors"
        />
        <line
          x1={24}
          y1={24}
          x2={pointer.x}
          y2={pointer.y}
          stroke={isKilled ? '#ff3d5a' : '#f8fafc'}
          strokeWidth={2.3}
          strokeLinecap="round"
        />
      </svg>
      <span className="text-[9px] font-bold tracking-widest uppercase text-slate-400 mt-0.5">{label}</span>
      <span className="text-[9px] font-mono tabular-nums text-slate-500 leading-none">
        {formatValue ? formatValue(value) : value.toFixed(1)}
      </span>
    </div>
  );
};
