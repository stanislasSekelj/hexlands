// Small creatures that cross the table, seen from above like everything else on
// it: a rat that darts along the margin, stops to sniff, then bolts, and a
// beetle that takes its time. One at a time, rarely, never over the board.

import { useEffect, useRef, useState } from 'react';

type Kind = 'rat' | 'beetle';

interface Crossing {
  id: number;
  kind: Kind;
  /** lane position along the cross axis, in % of the table */
  lane: number;
  /** rat: vertical lane near the left or right margin; beetle: horizontal lane near top or bottom */
  reverse: boolean;
  duration: number;
}

function Rat() {
  return (
    <svg viewBox="0 0 40 96" width={30} height={72} aria-hidden>
      <path className="tail" d="M20 60 C21 70 16 76 18 84 C20 90 26 92 24 96" stroke="#140b0c" strokeWidth={2.6} fill="none" strokeLinecap="round" />
      <g className="legs-a" fill="#0d0708">
        <ellipse cx={11} cy={30} rx={2.4} ry={3.6} />
        <ellipse cx={29} cy={52} rx={2.6} ry={4} />
      </g>
      <g className="legs-b" fill="#0d0708">
        <ellipse cx={29} cy={30} rx={2.4} ry={3.6} />
        <ellipse cx={11} cy={52} rx={2.6} ry={4} />
      </g>
      <ellipse cx={20} cy={44} rx={10.5} ry={17} fill="#0e0809" />
      <path d="M20 8 C24 12 27 20 26 28 L14 28 C13 20 16 12 20 8 Z" fill="#0e0809" />
      <circle cx={14.2} cy={24} r={3.6} fill="#1a0f11" />
      <circle cx={25.8} cy={24} r={3.6} fill="#1a0f11" />
      <path d="M17 10 L9 7 M17 11 L8 12 M23 10 L31 7 M23 11 L32 12" stroke="#2a1b1c" strokeWidth={0.6} />
      <path d="M13 34 C16 30 24 30 27 34" stroke="#3a2620" strokeOpacity={0.6} strokeWidth={1.2} fill="none" />
      <circle cx={17.4} cy={15.6} r={0.9} fill="#c98a3c" />
      <circle cx={22.6} cy={15.6} r={0.9} fill="#c98a3c" />
    </svg>
  );
}

function Beetle() {
  return (
    <svg viewBox="0 0 30 40" width={22} height={30} aria-hidden>
      <g stroke="#0b0708" strokeWidth={1.4} strokeLinecap="round" fill="none">
        <path className="legs-a" d="M8 14 L2 10 M22 22 L28 22 M8 30 L2 34" />
        <path className="legs-b" d="M22 14 L28 10 M8 22 L2 22 M22 30 L28 34" />
        <path d="M13 6 C11 2 9 1 7 1 M17 6 C19 2 21 1 23 1" strokeWidth={0.9} />
      </g>
      <ellipse cx={15} cy={8.5} rx={4.4} ry={3.6} fill="#0c0809" />
      <ellipse cx={15} cy={23} rx={8.4} ry={12} fill="#0f0b0c" />
      <path d="M15 12 L15 35" stroke="#000" strokeWidth={0.8} />
      <ellipse cx={11.6} cy={18} rx={2} ry={4.6} fill="#4a5a52" opacity={0.35} />
      <ellipse cx={18.4} cy={18} rx={2} ry={4.6} fill="#4a5a52" opacity={0.25} />
    </svg>
  );
}

const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const DEFAULT_EVERY: [number, number] = [16, 34];

export function TableCritters({ every = DEFAULT_EVERY }: { every?: [number, number] }) {
  const [current, setCurrent] = useState<Crossing | null>(null);
  const seq = useRef(0);
  const timer = useRef<number | undefined>(undefined);
  const next = useRef<() => void>(() => {});

  useEffect(() => {
    if (reducedMotion()) return;
    const schedule = (delay: number) => {
      timer.current = window.setTimeout(() => {
        const kind: Kind = Math.random() < 0.65 ? 'rat' : 'beetle';
        const nearStart = Math.random() < 0.5;
        setCurrent({
          id: ++seq.current,
          kind,
          lane: kind === 'rat' ? (nearStart ? 3 + Math.random() * 7 : 90 + Math.random() * 7) : nearStart ? 3 + Math.random() * 3 : 94 + Math.random() * 3,
          reverse: Math.random() < 0.5,
          duration: kind === 'rat' ? 5 + Math.random() * 2 : 34 + Math.random() * 12,
        });
      }, delay * 1000);
    };
    schedule(5);
    next.current = () => schedule(every[0] + Math.random() * (every[1] - every[0]));
    return () => window.clearTimeout(timer.current);
  }, [every]);

  if (!current) return null;
  const style =
    current.kind === 'rat'
      ? { left: `${current.lane}%`, animationDuration: `${current.duration}s` }
      : { top: `${current.lane}%`, animationDuration: `${current.duration}s` };
  return (
    <div className="table-critters" aria-hidden>
      <div
        key={current.id}
        className={`table-critter ${current.kind} ${current.reverse ? 'reverse' : ''}`}
        style={style}
        onAnimationEnd={(e) => {
          if (e.target !== e.currentTarget) return;
          setCurrent(null);
          next.current();
        }}
      >
        <div className="body">{current.kind === 'rat' ? <Rat /> : <Beetle />}</div>
      </div>
    </div>
  );
}
