// Silhouette animals that wander across a ground line, left and right.
// Each critter is a tiny shadow puppet: legs swing on hip pivots, crows and
// toads hop, bats flap. Motion is pure CSS; React only spawns and removes them.

import { useCallback, useEffect, useRef, useState } from 'react';

type Kind = 'cat' | 'fox' | 'crow' | 'toad' | 'rat' | 'bat';

interface Spec {
  w: number;
  h: number;
  /** seconds to cross the lane at scale 1 */
  crossing: [number, number];
  gait: number; // seconds per step
  flies?: boolean;
}

const SPECS: Record<Kind, Spec> = {
  cat: { w: 60, h: 36, crossing: [26, 34], gait: 0.42 },
  fox: { w: 72, h: 36, crossing: [16, 22], gait: 0.3 },
  crow: { w: 36, h: 30, crossing: [30, 40], gait: 0.55 },
  toad: { w: 34, h: 24, crossing: [40, 52], gait: 0.9 },
  rat: { w: 46, h: 22, crossing: [12, 16], gait: 0.16 },
  bat: { w: 40, h: 22, crossing: [9, 13], gait: 0.14, flies: true },
};

const EYE = '#e9b44c';

function CritterSvg({ kind }: { kind: Kind }) {
  const { w, h } = SPECS[kind];
  const leg = (x: number, y: number, len: number, phase: 'a' | 'b', width = 2.6) => (
    <rect className={`leg ${phase}`} x={x} y={y} width={width} height={len} rx={1.2} />
  );
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width={w} height={h} className={`critter-svg ${kind}`} aria-hidden>
      {kind === 'cat' && (
        <>
          {leg(14, 20, 15, 'a')}
          {leg(19, 20, 15, 'b')}
          {leg(40, 20, 15, 'b')}
          {leg(45, 20, 15, 'a')}
          <g className="body">
            <path className="tail" d="M12 16 C5 15 3 9 6 2" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" />
            <path d="M10 16 C10 11 16 9 26 9 C36 9 44 10 46 14 C48 18 44 23 36 23 L16 23 C11 23 10 20 10 16 Z" />
            <circle cx={50} cy={11} r={6.2} />
            <path d="M45 7 L46 0.5 L49.5 6 Z M51 6 L54.5 0.5 L55.5 7.5 Z" />
            <circle cx={52.6} cy={10.2} r={1} fill={EYE} />
          </g>
        </>
      )}
      {kind === 'fox' && (
        <>
          {leg(20, 20, 15, 'a', 2.4)}
          {leg(25, 20, 15, 'b', 2.4)}
          {leg(44, 20, 15, 'b', 2.4)}
          {leg(49, 20, 15, 'a', 2.4)}
          <g className="body">
            <path className="tail" d="M17 15 C9 12 2 15 1 22 C6 20 11 22 17 20 Z" />
            <path d="M14 15 C16 10 26 9 38 10 C46 10 50 12 53 15 C54 20 48 23 40 23 L20 23 C15 23 13 19 14 15 Z" />
            <path d="M50 14 C52 8 55 6 57 6 L58.5 0.5 L61 6.5 C63 7.5 68 11 71 13.5 C67 15.5 61 16.5 56 17 C53 17 50 16.5 50 14 Z" />
            <circle cx={60} cy={10.5} r={0.9} fill={EYE} />
          </g>
        </>
      )}
      {kind === 'crow' && (
        <g className="hop">
          <path d="M18 21 L17 29 M23 21 L24 29" stroke="currentColor" strokeWidth={1.4} />
          <path d="M9 18 L0 23 L10 21 Z" />
          <path d="M6 18 C6 12 12 8 20 9 C23 5.5 29 5.5 31.5 8.5 L36 10 L31.5 12 C30.5 16 27 20 20 21 L10 22 Z" />
          <circle cx={28.6} cy={8.6} r={0.8} fill={EYE} />
        </g>
      )}
      {kind === 'toad' && (
        <g className="hop">
          <path d="M3 21 C2 13 8 8 16 8 C22 7 28 9 30 13 C33 15 33 19 30 22 Z" />
          <circle cx={21} cy={8.5} r={3.2} />
          <circle cx={26.5} cy={9.5} r={3} />
          <path d="M5 21 C3 15 10 14 13 21 Z" opacity={0.85} />
          <circle cx={22} cy={7.6} r={0.9} fill={EYE} />
          <circle cx={27.4} cy={8.6} r={0.9} fill={EYE} />
        </g>
      )}
      {kind === 'rat' && (
        <>
          {leg(14, 15, 6, 'a', 2)}
          {leg(18, 15, 6, 'b', 2)}
          {leg(30, 15, 6, 'b', 2)}
          {leg(34, 15, 6, 'a', 2)}
          <g className="body">
            <path className="tail" d="M9 14 C3 15 2 20 -6 19" fill="none" stroke="currentColor" strokeWidth={1.4} />
            <path d="M8 14 C8 9 14 7 22 7 C30 7 34 9 37 11 L45 13.5 L37 15.5 C34 18 28 19 22 19 L13 19 C10 19 8 17 8 14 Z" />
            <circle cx={33} cy={8} r={2.6} />
            <circle cx={39.5} cy={11.6} r={0.7} fill={EYE} />
          </g>
        </>
      )}
      {kind === 'bat' && (
        <g className="body">
          <path className="wing" d="M20 10 C14 3 8 3 1 5.5 C4.5 8 5.5 10 4.5 12.5 C8.5 10.5 12 12 14 14.5 Z" />
          <path className="wing" d="M20 10 C26 3 32 3 39 5.5 C35.5 8 34.5 10 35.5 12.5 C31.5 10.5 28 12 26 14.5 Z" />
          <ellipse cx={20} cy={11} rx={3.4} ry={4.6} />
          <path d="M17.6 7.6 L17 4.5 L19 6.8 Z M22.4 7.6 L23 4.5 L21 6.8 Z" />
        </g>
      )}
    </svg>
  );
}

interface Live {
  id: number;
  kind: Kind;
  dir: 1 | -1;
  duration: number;
  scale: number;
  lift: number; // px above the ground line (flyers only)
  delay: number;
}

const WALKERS: Kind[] = ['cat', 'fox', 'crow', 'toad', 'rat', 'cat', 'crow'];

const rand = (a: number, b: number) => a + Math.random() * (b - a);

/**
 * @param max how many critters may be on stage at once
 * @param every [min,max] seconds between spawns
 * @param bats include bats flying above the ground line
 */
export function Critters({
  max = 4,
  every = [4, 9],
  bats = true,
  scale = 1,
}: {
  max?: number;
  every?: [number, number];
  bats?: boolean;
  scale?: number;
}) {
  const [live, setLive] = useState<Live[]>([]);
  const nextId = useRef(1);
  const reduced = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const spawn = useCallback(
    (midway: boolean) => {
      setLive((cur) => {
        if (cur.length >= max) return cur;
        const pool: Kind[] = bats && Math.random() < 0.18 ? ['bat'] : WALKERS;
        const kind = pool[Math.floor(Math.random() * pool.length)];
        const spec = SPECS[kind];
        const s = scale * rand(0.8, 1.15);
        const duration = rand(...spec.crossing) / Math.max(0.6, s);
        return [
          ...cur,
          {
            id: nextId.current++,
            kind,
            dir: Math.random() < 0.5 ? 1 : -1,
            duration,
            scale: s,
            lift: spec.flies ? rand(90, 220) : 0,
            // A negative delay starts the first wave already mid-stage.
            delay: midway ? -rand(0.15, 0.75) * duration : 0,
          },
        ];
      });
    },
    [max, bats, scale],
  );

  useEffect(() => {
    if (reduced) return;
    for (let i = 0; i < Math.min(2, max); i++) spawn(true);
    let timer = 0;
    const loop = () => {
      spawn(false);
      timer = window.setTimeout(loop, rand(...every) * 1000);
    };
    timer = window.setTimeout(loop, rand(...every) * 1000);
    return () => clearTimeout(timer);
  }, [spawn, every, max, reduced]);

  if (reduced) return null;

  return (
    <div className="critters" aria-hidden>
      {live.map((c) => (
        <div
          key={c.id}
          className={`critter ${c.dir === 1 ? 'rightward' : 'leftward'}`}
          style={{
            animationDuration: `${c.duration}s`,
            animationDelay: `${c.delay}s`,
            bottom: c.lift,
            ['--gait' as string]: `${SPECS[c.kind].gait}s`,
          }}
          onAnimationEnd={(e) => {
            if (e.target === e.currentTarget) setLive((cur) => cur.filter((x) => x.id !== c.id));
          }}
        >
          <div className="critter-flip" style={{ transform: `scale(${c.scale * c.dir}, ${c.scale})` }}>
            <CritterSvg kind={c.kind} />
          </div>
        </div>
      ))}
    </div>
  );
}
