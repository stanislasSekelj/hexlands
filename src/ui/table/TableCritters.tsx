// Small creatures that cross the table, seen from above like everything else on
// it: a rat that darts along the margin, stops to sniff, then bolts, and a
// beetle that takes its time. One at a time, rarely, never over the board.
//
// A click squashes one: it goes flat under the palm, legs splayed out to its
// sides, gives a small squeal, and after a moment or two it peels itself up and
// limps off the way it was going. In a room the host's screen sends the
// creatures out (net/table.ts), so everyone sees the same one, and everyone
// else sees the hand of whoever squashed it come in from their seat and slap
// down on it.

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent, type RefObject } from 'react';
import type { Player, PlayerId } from '../../engine';
import type { Session } from '../../net/session';
import type { CritterKind, TableEvent } from '../../net/table';
import { squeal } from '../sound';
import { SpectralHand } from './TheftScene';

type Kind = CritterKind;
type Pt = { x: number; y: number };

interface Crossing {
  id: number;
  kind: Kind;
  /** lane position along the cross axis, in % of the table */
  lane: number;
  /** rat: vertical lane near the left or right margin; beetle: horizontal lane near top or bottom */
  reverse: boolean;
  duration: number;
}

/**
 * crossing: on its way, as its CSS animation takes it. held: stopped dead
 * while another player's hand comes down on it. squashed: flat. fleeing:
 * limping off the table from where it was squashed.
 */
type Phase = 'crossing' | 'held' | 'squashed' | 'fleeing';

interface Critter extends Crossing {
  phase: Phase;
  /** Where it was squashed, in % of the table: its centre from then on. */
  at: Pt | null;
  /** How many times it has been squashed. */
  hits: number;
}

interface Reach {
  key: number;
  by: Player;
  at: Pt;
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
      {/* Squashed: all four limbs flung straight out to the sides, paws spread. */}
      <g className="splay" stroke="#0d0708" strokeWidth={2.4} strokeLinecap="round" fill="#0d0708">
        <path className="limb" d="M12 30 L2 25" />
        <path className="limb" d="M28 30 L38 25" />
        <path className="limb" d="M12 52 L1 57" />
        <path className="limb" d="M28 52 L39 57" />
        <circle cx={1.6} cy={24.6} r={1.6} stroke="none" />
        <circle cx={38.4} cy={24.6} r={1.6} stroke="none" />
        <circle cx={0.8} cy={57.4} r={1.7} stroke="none" />
        <circle cx={39.2} cy={57.4} r={1.7} stroke="none" />
      </g>
      <ellipse cx={20} cy={44} rx={10.5} ry={17} fill="#0e0809" />
      <path d="M20 8 C24 12 27 20 26 28 L14 28 C13 20 16 12 20 8 Z" fill="#0e0809" />
      <circle cx={14.2} cy={24} r={3.6} fill="#1a0f11" />
      <circle cx={25.8} cy={24} r={3.6} fill="#1a0f11" />
      <path d="M17 10 L9 7 M17 11 L8 12 M23 10 L31 7 M23 11 L32 12" stroke="#2a1b1c" strokeWidth={0.6} />
      <path d="M13 34 C16 30 24 30 27 34" stroke="#3a2620" strokeOpacity={0.6} strokeWidth={1.2} fill="none" />
      <g className="eyes">
        <circle cx={17.4} cy={15.6} r={0.9} fill="#c98a3c" />
        <circle cx={22.6} cy={15.6} r={0.9} fill="#c98a3c" />
      </g>
      <path className="dazed-eyes" d="M16.4 14.6 L18.4 16.6 M18.4 14.6 L16.4 16.6 M21.6 14.6 L23.6 16.6 M23.6 14.6 L21.6 16.6" stroke="#c98a3c" strokeWidth={0.6} strokeLinecap="round" />
    </svg>
  );
}

function Beetle() {
  return (
    <svg viewBox="0 0 30 40" width={22} height={30} aria-hidden>
      <g stroke="#0b0708" strokeWidth={1.4} strokeLinecap="round" fill="none">
        <path className="legs-a" d="M8 14 L2 10 M22 22 L28 22 M8 30 L2 34" />
        <path className="legs-b" d="M22 14 L28 10 M8 22 L2 22 M22 30 L28 34" />
        {/* Squashed: six legs straight out sideways, bent at the knee. */}
        <g className="splay">
          <path className="limb" d="M8 14 L3 12.5 L0.5 14" />
          <path className="limb" d="M22 14 L27 12.5 L29.5 14" />
          <path className="limb" d="M7 22 L2 21.5 L0 23" />
          <path className="limb" d="M23 22 L28 21.5 L30 23" />
          <path className="limb" d="M8 30 L3 31.5 L0.5 30" />
          <path className="limb" d="M22 30 L27 31.5 L29.5 30" />
        </g>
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
/** How long a creature lies flat before it picks itself up, in milliseconds: from this, up to `FLAT_MS[1]` more. */
const FLAT_MS: [number, number] = [1300, 900];
/** Fleeing, in % of the table a second: a dazed rat is slower than a fresh one; a beetle, frightened, a little quicker. */
const FLEE_SPEED: Record<Kind, number> = { rat: 26, beetle: 4.5 };
/** How long another player's hand takes from leaving its seat to landing on the creature. */
const LAND_MS = 520;
const REACH_MS = 1350;

/** Where a creature leaves the table from `at`, carrying on the way it was going. */
function exitFrom(c: Crossing, at: Pt): Pt {
  if (c.kind === 'rat') return { x: at.x, y: c.reverse ? 110 : -12 };
  return { x: c.reverse ? -6 : 105, y: at.y };
}

export function TableCritters({
  session,
  seat,
  players,
  every = DEFAULT_EVERY,
}: {
  session: Session;
  /** The seat played from this screen, in a room: who a squash here is sent as. */
  seat: PlayerId | null;
  players: Player[];
  every?: [number, number];
}) {
  const [critter, setCritterState] = useState<Critter | null>(null);
  const [reach, setReach] = useState<Reach | null>(null);
  const current = useRef<Critter | null>(null);
  const seq = useRef(0);
  const reachSeq = useRef(0);
  const timer = useRef<number | undefined>(undefined);
  const recover = useRef<number | undefined>(undefined);
  const land = useRef<number | undefined>(undefined);
  const next = useRef<() => void>(() => {});
  const root = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const reduced = useRef(reducedMotion());
  const guest = session.kind === 'guest';

  const setCritter = useCallback((c: Critter | null) => {
    current.current = c;
    setCritterState(c);
  }, []);

  const finish = useCallback(() => {
    window.clearTimeout(recover.current);
    setCritter(null);
    if (!guest) next.current();
  }, [setCritter, guest]);

  const start = useCallback(
    (c: Crossing) => {
      window.clearTimeout(recover.current);
      window.clearTimeout(land.current);
      setCritter({ ...c, phase: 'crossing', at: null, hits: 0 });
      // With motion reduced nothing is shown here, but the next creature still comes (for the room's other screens).
      if (reduced.current && !guest) timer.current = window.setTimeout(() => finish(), c.duration * 1000);
    },
    [setCritter, finish, guest],
  );

  // The creatures are sent out here, unless this is a guest's screen: then the host sends them.
  useEffect(() => {
    if (guest) return;
    const schedule = (delay: number) => {
      timer.current = window.setTimeout(() => {
        const kind: Kind = Math.random() < 0.65 ? 'rat' : 'beetle';
        const nearStart = Math.random() < 0.5;
        const c: Crossing = {
          id: ++seq.current,
          kind,
          lane: kind === 'rat' ? (nearStart ? 3 + Math.random() * 7 : 90 + Math.random() * 7) : nearStart ? 3 + Math.random() * 3 : 94 + Math.random() * 3,
          reverse: Math.random() < 0.5,
          duration: kind === 'rat' ? 5 + Math.random() * 2 : 34 + Math.random() * 12,
        };
        start(c);
        session.tell?.({ k: 'critter', ...c });
      }, delay * 1000);
    };
    schedule(5);
    next.current = () => schedule(every[0] + Math.random() * (every[1] - every[0]));
    return () => window.clearTimeout(timer.current);
  }, [every, guest, session, start]);

  useEffect(
    () => () => {
      window.clearTimeout(recover.current);
      window.clearTimeout(land.current);
    },
    [],
  );

  /** Flattens the creature at `at`, its `n`th squashing; it gets up again after a moment. */
  const squashAt = useCallback(
    (at: Pt, n: number) => {
      const c = current.current;
      if (!c) return;
      window.clearTimeout(recover.current);
      setCritter({ ...c, phase: 'squashed', at, hits: n });
      if (!reduced.current) squeal(c.kind);
      recover.current = window.setTimeout(
        () => {
          const now = current.current;
          if (now && now.id === c.id && now.phase === 'squashed') setCritter({ ...now, phase: 'fleeing' });
        },
        FLAT_MS[0] + Math.random() * FLAT_MS[1],
      );
    },
    [setCritter],
  );

  // What the other screens of a room say happened on the table.
  useEffect(
    () =>
      session.listen({
        table(e: TableEvent) {
          if (e.k === 'critter') {
            if (guest) start(e);
            return;
          }
          const c = current.current;
          if (!c || c.id !== e.id || e.n <= c.hits || e.by === seat) return;
          const by = players[e.by];
          const at = { x: e.x, y: e.y };
          // It stops dead where the squasher saw it, and their hand comes down on it there.
          window.clearTimeout(recover.current);
          window.clearTimeout(land.current);
          setCritter({ ...c, phase: 'held', at, hits: e.n - 1 });
          if (by && !reduced.current) setReach({ key: ++reachSeq.current, by, at });
          land.current = window.setTimeout(() => squashAt(at, e.n), by && !reduced.current ? LAND_MS : 0);
        },
      }),
    [session, guest, seat, players, start, squashAt, setCritter],
  );

  // A creature getting up limps off the table the way it was going.
  const fleeing = critter?.phase === 'fleeing' ? critter : null;
  useEffect(() => {
    const el = body.current;
    if (!fleeing || !fleeing.at || !el) return;
    const to = exitFrom(fleeing, fleeing.at);
    const far = Math.hypot(to.x - fleeing.at.x, to.y - fleeing.at.y);
    const motion = el.animate(
      [
        { left: `${fleeing.at.x}%`, top: `${fleeing.at.y}%` },
        { left: `${to.x}%`, top: `${to.y}%` },
      ],
      // Slow to get going, still shaken; then away.
      { duration: (far / FLEE_SPEED[fleeing.kind]) * 1000, easing: 'cubic-bezier(0.55, 0, 0.75, 0.9)', fill: 'forwards' },
    );
    motion.onfinish = () => finish();
    return () => motion.cancel();
  }, [fleeing?.id, fleeing?.hits, fleeing?.phase, finish]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Where the creature's middle is now, in % of the table. */
  const whereNow = (): Pt | null => {
    const el = body.current;
    const box = root.current;
    if (!el || !box) return null;
    const r = el.getBoundingClientRect();
    const R = box.getBoundingClientRect();
    if (R.width === 0 || R.height === 0) return null;
    return { x: ((r.left + r.width / 2 - R.left) / R.width) * 100, y: ((r.top + r.height / 2 - R.top) / R.height) * 100 };
  };

  const onPress = (e: PointerEvent) => {
    const c = current.current;
    if (!c || c.phase === 'squashed' || c.phase === 'held') return;
    e.preventDefault();
    e.stopPropagation();
    const at = whereNow();
    if (!at) return;
    const n = c.hits + 1;
    squashAt(at, n);
    if (seat !== null) session.tell?.({ k: 'squash', id: c.id, n, x: at.x, y: at.y, by: seat });
  };

  if (reduced.current || (!critter && !reach)) return null;
  const style: CSSProperties | undefined = !critter
    ? undefined
    : critter.at
      ? { left: `${critter.at.x}%`, top: `${critter.at.y}%` }
      : critter.kind === 'rat'
        ? { left: `${critter.lane}%`, animationDuration: `${critter.duration}s` }
        : { top: `${critter.lane}%`, animationDuration: `${critter.duration}s` };
  return (
    <div ref={root} className="table-critters" aria-hidden>
      {critter && (
        <div
          key={critter.id}
          ref={body}
          className={`table-critter ${critter.kind} ${critter.reverse ? 'reverse' : ''} ${critter.phase}`}
          style={style}
          onPointerDown={onPress}
          onAnimationEnd={(e) => {
            if (e.target !== e.currentTarget || current.current?.phase !== 'crossing') return;
            finish();
          }}
        >
          {critter.phase === 'squashed' && <span key={critter.hits} className="critter-splat" />}
          <div className="body">{critter.kind === 'rat' ? <Rat /> : <Beetle />}</div>
        </div>
      )}
      {/* The hand finishes its motion even if the creature has already left. */}
      {reach && <SquashReach key={reach.key} reach={reach} root={root} onDone={() => setReach(null)} />}
    </div>
  );
}

const DEG = Math.PI / 180;
const heading = (from: Pt, to: Pt) => Math.atan2(to.x - from.x, from.y - to.y) / DEG;

/**
 * Another player's hand reaching from their seat to slap down on the creature
 * at `reach.at`, landing `LAND_MS` in, then drawing back. Their hand at the
 * seat is left empty meanwhile.
 */
function SquashReach({ reach, root, onDone }: { reach: Reach; root: RefObject<HTMLDivElement | null>; onDone: () => void }) {
  const arm = useRef<HTMLDivElement>(null);
  const [lay, setLay] = useState<{ u: number; at: Pt; theta: number; away: number } | null>(null);
  const done = useRef(onDone);
  done.current = onDone;

  useLayoutEffect(() => {
    const box = root.current;
    if (!box) return;
    const R = box.getBoundingClientRect();
    const at = { x: (reach.at.x / 100) * R.width, y: (reach.at.y / 100) * R.height };
    const seatEl = box.parentElement?.querySelector<HTMLElement>(`.seat[data-seat="${reach.by.id}"]`);
    const handW = seatEl?.querySelector<HTMLElement>('.hand-arm')?.offsetWidth || 160;
    const u = (handW * 1.05) / 200;
    const s = seatEl?.getBoundingClientRect();
    const from = s ? { x: s.left - R.left, y: s.top - R.top } : { x: at.x, y: R.height + 300 * u };
    setLay({ u, at, theta: heading(from, at), away: Math.hypot(at.x - from.x, at.y - from.y) + 170 * u });
  }, [reach, root]);

  useEffect(() => {
    const el = arm.current;
    if (!lay || !el) return;
    const seatEl = root.current?.parentElement?.querySelector(`.seat[data-seat="${reach.by.id}"]`);
    seatEl?.classList.add('reaching');
    const pose = (d: number, scale: number) => `translate(${lay.at.x}px, ${lay.at.y}px) rotate(${lay.theta}deg) translateY(${d}px) scale(${scale})`;
    const t = (ms: number) => ms / REACH_MS;
    const motion = el.animate(
      [
        { transform: pose(lay.away, 1.12), opacity: 0, offset: 0, easing: 'cubic-bezier(0.2, 0.7, 0.3, 1)' },
        { opacity: 1, offset: t(200) },
        // Raised over it for a breath, then down hard.
        { transform: pose(0, 1.16), offset: t(400), easing: 'cubic-bezier(0.6, 0, 1, 0.6)' },
        { transform: pose(0, 0.96), offset: t(LAND_MS), easing: 'ease-out' },
        { transform: pose(0, 1), offset: t(LAND_MS + 90) },
        { transform: pose(0, 1), opacity: 1, offset: t(LAND_MS + 330), easing: 'cubic-bezier(0.5, 0, 0.75, 0.3)' },
        { transform: pose(lay.away, 1.06), opacity: 0, offset: 1 },
      ],
      { duration: REACH_MS, fill: 'both' },
    );
    motion.onfinish = () => done.current();
    return () => {
      motion.cancel();
      seatEl?.classList.remove('reaching');
    };
  }, [lay, reach, root]);

  return (
    <div ref={arm} className="squash-reach" style={{ opacity: 0 }}>
      {lay && (
        <div className="theft-hand" style={{ left: -98 * lay.u, top: -132 * lay.u, width: 200 * lay.u, height: 300 * lay.u }}>
          <SpectralHand player={reach.by} />
        </div>
      )}
    </div>
  );
}
