// A theft played out over the table (see ../theft.ts for which ones, and why
// the scene can come after the engine has settled the draw).
//
//   draw:  the victim's hand comes in from their seat holding their cards face
//          down in a fan. The thief picks one; it slides out from behind the
//          fingers, turns over for the thief, and flies to the thief's seat.
//   taken: the victim's cards rise in a fan at the foot of the screen, and the
//          thief's hand reaches in from its seat, takes one and leaves with it.
//
// Everything is placed in the scene's own pixels, worked out once from the
// table's size and the seats' corners, and moved with the Web Animations API.

import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { RESOURCE_INFO } from '../../content';
import type { Player } from '../../engine';
import { flick } from '../sound';
import type { Theft } from '../theft';
import { CardArt, fanAngles } from './Cards';
import { mix } from '../color';
import { CovenHand, SLEEVE } from './CovenHand';

type Pt = { x: number; y: number };

interface Layout {
  W: number;
  H: number;
  /** Pixels per unit of the hand's 200 × 300 box. */
  u: number;
  card: { w: number; h: number; gap: number };
  /** The point the fan turns about. */
  pivot: Pt;
  angles: number[];
  /** Which way the hand points, in degrees clockwise from straight up. */
  theta: number;
  /** How far back along its arm the hand starts, and leaves to. */
  away: number;
  /** taken: where the fingertips close on the card, and which card it is. */
  grip: Pt;
  chosen: number;
  /** draw: the thief's seat, where the card flies. */
  home: Pt;
}

const DEG = Math.PI / 180;
/** How the victim's own fan opens at the foot of the screen: wide enough that each card's corner shows. */
const YOURS = { step: 12, spread: 84 };
const tf = (p: Pt) => `translate(${p.x}px, ${p.y}px)`;
const along = (deg: number, len: number): Pt => ({ x: Math.sin(deg * DEG) * len, y: -Math.cos(deg * DEG) * len });
const heading = (from: Pt, to: Pt) => Math.atan2(to.x - from.x, from.y - to.y) / DEG;
const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);

function seatCorner(root: HTMLElement, id: number): Pt {
  const R = root.getBoundingClientRect();
  const seat = root.parentElement?.querySelector(`.seat[data-seat="${id}"]`);
  if (!seat) return { x: 0, y: R.height };
  const r = seat.getBoundingClientRect();
  return { x: r.left - R.left, y: r.top - R.top };
}

function layOut(root: HTMLElement, t: Theft): Layout {
  const { width: W, height: H } = root.getBoundingClientRect();
  const u = Math.min(H * 0.36, W * 0.3) / 200;
  const centre = { x: W / 2, y: H / 2 };
  if (t.mode === 'draw') {
    const corner = seatCorner(root, t.victim);
    const theta = heading(corner, centre);
    const thief = seatCorner(root, t.thief);
    const toCentre = heading(thief, centre);
    const reach = Math.min(W, H) * 0.16;
    return {
      W,
      H,
      u,
      card: { w: 78 * u, h: 117 * u, gap: 22 * u },
      pivot: centre,
      angles: fanAngles(t.count, 18, 110),
      theta,
      away: dist(centre, corner) + 330 * u,
      grip: centre,
      chosen: -1,
      home: { x: thief.x + along(toCentre, reach).x, y: thief.y + along(toCentre, reach).y },
    };
  }
  const h = Math.min(H * 0.27, W * 0.18);
  const card = { w: (h * 2) / 3, h, gap: h * 0.42 };
  const pivot = { x: W / 2, y: H + card.gap + h * 0.06 };
  const angles = fanAngles(t.count, YOURS.step, YOURS.spread);
  let chosen = Math.floor(t.count / 2);
  if (t.cards) {
    const mine = t.cards.flatMap((r, i) => (r === t.resource ? [i] : []));
    chosen = mine[Math.floor(mine.length / 2)] ?? chosen;
  }
  const g = along(angles[chosen] ?? 0, card.gap + h * 0.86);
  const grip = { x: pivot.x + g.x, y: pivot.y + g.y };
  const corner = seatCorner(root, t.thief);
  return { W, H, u, card, pivot, angles, theta: heading(corner, grip), away: dist(grip, corner) + 320 * u, grip, chosen, home: corner };
}

export function TheftScene({ theft, thief, victim, onDone }: { theft: Theft; thief: Player; victim: Player; onDone: () => void }) {
  const root = useRef<HTMLDivElement>(null);
  const [lay, setLay] = useState<Layout | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [caption, setCaption] = useState('');
  const pick = useRef<((i: number) => void) | null>(null);
  const skip = useRef<() => void>(() => {});
  const cards = useRef<(HTMLDivElement | null)[]>([]);
  const lifts = useRef<(HTMLDivElement | null)[]>([]);
  const scrim = useRef<HTMLDivElement>(null);
  const held = useRef<HTMLDivElement>(null);
  const loose = useRef<HTMLDivElement>(null);
  const flip = useRef<HTMLDivElement>(null);
  const fan = useRef<HTMLDivElement>(null);
  const reach = useRef<HTMLDivElement>(null);
  const done = useRef(onDone);
  done.current = onDone;

  useLayoutEffect(() => {
    if (root.current) setLay(layOut(root.current, theft));
  }, [theft]);

  useEffect(() => {
    if (!lay || !root.current) return;
    const el = root.current;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let skipped = false;
    let dead = false;
    let release = () => {};
    const skipping = new Promise<void>((r) => (release = r));
    /**
     * A motion: instant when motion is reduced or the scene is skipped. A skipped one is
     * finished at once, which needs no frame drawn, so it ends in a tab nobody is looking at too.
     */
    const play = (node: Element | null, frames: Keyframe[], ms: number, easing = 'ease', delay = 0) => {
      if (!node) return Promise.resolve();
      const quick = reduced || skipped;
      const motion = node.animate(frames, { duration: quick ? 1 : ms, delay: quick ? 0 : delay, easing, fill: 'both' });
      if (skipped) motion.finish();
      return motion.finished.then(
        () => {},
        () => {},
      );
    };
    /** A pause to look at something: kept when motion is reduced, cut short when skipped. */
    const hold = (ms: number) => (skipped ? Promise.resolve() : Promise.race([new Promise<void>((r) => setTimeout(r, ms)), skipping]));
    skip.current = () => {
      if (skipped) return;
      skipped = true;
      release();
      // The scene's own motions jump to their end. A looping one (a glow, a flicker) has no end, and finish() would throw.
      for (const a of el.getAnimations({ subtree: true })) if (a.effect?.getComputedTiming().endTime !== Infinity) a.finish();
    };
    // A theft played out in a tab nobody is looking at would never end, since its motions only run
    // while the page is drawn, and the moves after it would wait. One the player only watches is skipped.
    const unseen = () => {
      if (document.hidden && theft.mode === 'taken') skip.current();
    };
    document.addEventListener('visibilitychange', unseen);
    unseen();
    const { pivot, angles, theta, away, card } = lay;
    const placed = (a: number) => `rotate(${a}deg)`;
    const armAt = (p: Pt, d: number) => `${tf(p)} rotate(${theta}deg) translateY(${d}px)`;
    // A hand comes out of its spectre as it reaches in, and goes back into it as it leaves.
    const arrive = (p: Pt): Keyframe[] => [{ transform: armAt(p, away), opacity: 0 }, { opacity: 1, offset: 0.5 }, { transform: armAt(p, 0), opacity: 1 }];
    const leave = (p: Pt): Keyframe[] => [{ transform: armAt(p, 0), opacity: 1 }, { opacity: 1, offset: 0.45 }, { transform: armAt(p, away), opacity: 0 }];
    const v = RESOURCE_INFO[theft.resource].name;

    const draw = async () => {
      setCaption(`Draw a card from ${victim.name}’s hand.`);
      void play(scrim.current, [{ opacity: 0 }, { opacity: 1 }], 350);
      cards.current.forEach((c, i) => void play(c, [{ transform: placed(0) }, { transform: placed(angles[i]) }], 600, 'ease-out', 450));
      await play(held.current, arrive(pivot), 850, 'cubic-bezier(0.2, 0.75, 0.25, 1)');
      if (dead) return;
      setChoosing(true);
      cards.current[Math.floor(angles.length / 2)]?.focus({ preventScroll: true });
      const i = await new Promise<number>((r) => (pick.current = r));
      pick.current = null;
      if (dead) return;
      setChoosing(false);
      flick();
      // Out from behind the fingers, along its own length.
      const slide = 82 * lay.u;
      const lift = lifts.current[i];
      await play(lift, [{ transform: lift ? getComputedStyle(lift).transform.replace('none', 'translateY(0)') : 'none' }, { transform: `translateY(${-slide}px)` }], 380, 'ease-out');
      if (dead) return;
      // Clear of the hand: from here it is the thief's, so it leaves the fan.
      const turn = theta + angles[i];
      const off = along(turn, card.gap + card.h / 2 + slide);
      const at = { x: pivot.x + off.x - card.w / 2, y: pivot.y + off.y - card.h / 2 };
      const flat = Math.round(turn / 360) * 360;
      const shown = { x: lay.W / 2 - card.w / 2, y: lay.H / 2 - card.h * 1.05 };
      const home = { x: lay.home.x - card.w / 2, y: lay.home.y - card.h / 2 };
      if (cards.current[i]) cards.current[i]!.style.visibility = 'hidden';
      if (loose.current) loose.current.style.visibility = 'visible';
      void play(held.current, leave(pivot), 800, 'cubic-bezier(0.5, 0, 0.75, 0.3)', 150);
      void play(flip.current, [{ transform: 'rotateY(0deg)' }, { transform: 'rotateY(180deg)' }], 520, 'ease-in-out', 250);
      await play(loose.current, [{ transform: `${tf(at)} rotate(${turn}deg)` }, { transform: `${tf(shown)} rotate(${flat}deg) scale(1.35)` }], 650, 'cubic-bezier(0.2, 0.7, 0.3, 1)');
      await hold(300);
      if (dead) return;
      setCaption(`${thief.name} draws ${v}.`);
      await hold(950);
      if (dead) return;
      void play(scrim.current, [{ opacity: 1 }, { opacity: 0 }], 450, 'ease', 250);
      await play(
        loose.current,
        [
          { transform: `${tf(shown)} rotate(${flat}deg) scale(1.35)`, opacity: 1 },
          { transform: `${tf(home)} rotate(${flat + 20}deg) scale(0.35)`, opacity: 0 },
        ],
        650,
        'cubic-bezier(0.5, 0, 0.8, 0.4)',
      );
    };

    const taken = async () => {
      const { grip, chosen } = lay;
      const rise = { x: pivot.x, y: pivot.y + card.h * 1.15 };
      setCaption(`${thief.name} reaches for ${victim.name}’s cards.`);
      void play(scrim.current, [{ opacity: 0 }, { opacity: 1 }], 350);
      void play(fan.current, [{ transform: tf(rise) }, { transform: tf(pivot) }], 550, 'cubic-bezier(0.2, 0.75, 0.25, 1)');
      cards.current.forEach((c, i) => void play(c, [{ transform: placed(0) }, { transform: placed(angles[i]) }], 600, 'ease-out', 200));
      await play(reach.current, arrive(grip), 950, 'cubic-bezier(0.25, 0.7, 0.25, 1)', 550);
      if (dead) return;
      flick();
      const c = cards.current[chosen];
      const lift = card.h * 0.12;
      const from = `${placed(angles[chosen])} translateY(0px)`;
      const up = `${placed(angles[chosen])} translateY(${-lift}px)`;
      reach.current?.classList.add('grab');
      c?.classList.add('taken');
      await play(c, [{ transform: from }, { transform: up }], 280, 'ease-out');
      await hold(220);
      if (dead) return;
      const back = along(theta + 180, away);
      void play(reach.current, leave(grip), 950, 'cubic-bezier(0.5, 0, 0.75, 0.3)');
      await play(c, [{ transform: `translate(0px, 0px) ${up}`, opacity: 1 }, { opacity: 1, offset: 0.45 }, { transform: `${tf(back)} ${up}`, opacity: 0 }], 950, 'cubic-bezier(0.5, 0, 0.75, 0.3)');
      if (dead) return;
      setCaption(theft.cards ? `${thief.name} took ${victim.name}’s ${v}.` : `${thief.name} took a card from ${victim.name}.`);
      // The fan closes over the gap.
      const rest = fanAngles(angles.length - 1, YOURS.step, YOURS.spread);
      cards.current.forEach((k, i) => {
        if (i !== chosen) void play(k, [{ transform: placed(angles[i]) }, { transform: placed(rest[i < chosen ? i : i - 1]) }], 420, 'ease-in-out');
      });
      await hold(1100);
      if (dead) return;
      void play(scrim.current, [{ opacity: 1 }, { opacity: 0 }], 450, 'ease', 150);
      await play(fan.current, [{ transform: tf(pivot) }, { transform: tf(rise) }], 500, 'cubic-bezier(0.5, 0, 0.75, 0.3)');
    };

    void (theft.mode === 'draw' ? draw() : taken()).then(() => {
      if (!dead) done.current();
    });
    return () => {
      dead = true;
      document.removeEventListener('visibilitychange', unseen);
      pick.current?.(-1);
    };
  }, [lay, theft, thief.name, victim.name]);

  const onKey = (e: KeyboardEvent, i: number) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      pick.current?.(i);
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      cards.current[i + (e.key === 'ArrowLeft' ? -1 : 1)]?.focus({ preventScroll: true });
    }
  };

  const style = {
    ['--thief' as string]: thief.color,
    ['--u' as string]: lay?.u ?? 1,
  };
  const handBox = (lay: Layout, x: number, y: number) => ({ left: -x * lay.u, top: -y * lay.u, width: 200 * lay.u, height: 300 * lay.u });
  const cardBox = (lay: Layout) => ({
    left: -lay.card.w / 2,
    top: -(lay.card.gap + lay.card.h),
    width: lay.card.w,
    height: lay.card.h,
    transformOrigin: `${lay.card.w / 2}px ${lay.card.gap + lay.card.h}px`,
  });

  return (
    <div
      ref={root}
      className={`theft-scene ${theft.mode} ${choosing ? 'choosing' : ''}`}
      style={style}
      onClick={theft.mode === 'taken' ? () => skip.current() : undefined}
    >
      <div ref={scrim} className="theft-scrim" />
      {lay && theft.mode === 'draw' && (
        <>
          <div ref={held} className="theft-held" style={{ transform: `${tf(lay.pivot)} rotate(${lay.theta}deg) translateY(${lay.away}px)`, opacity: 0 }}>
            <div role="group" aria-label={`${victim.name}’s cards, face down`}>
              {lay.angles.map((_, i) => (
                <div
                  key={i}
                  ref={(n) => {
                    cards.current[i] = n;
                  }}
                  className="theft-card"
                  role="button"
                  tabIndex={choosing ? 0 : -1}
                  aria-label={`Card ${i + 1} of ${lay.angles.length}`}
                  style={{ ...cardBox(lay), transform: 'rotate(0deg)' }}
                  onClick={() => pick.current?.(i)}
                  onKeyDown={(e) => onKey(e, i)}
                >
                  <div
                    className="lift"
                    ref={(n) => {
                      lifts.current[i] = n;
                    }}
                  >
                    <CardArt />
                  </div>
                </div>
              ))}
            </div>
            <div className="theft-hand" style={handBox(lay, 100, 118)}>
              <SpectralHand player={victim} />
            </div>
          </div>
          <div ref={loose} className="theft-loose" style={{ width: lay.card.w, height: lay.card.h }}>
            <div ref={flip} className="card-flip">
              <CardArt className="back" />
              <CardArt className="face" r={theft.resource} />
            </div>
          </div>
        </>
      )}
      {lay && theft.mode === 'taken' && (
        <>
          <div ref={fan} className="theft-fan" style={{ transform: tf({ x: lay.pivot.x, y: lay.pivot.y + lay.card.h * 1.15 }) }}>
            {lay.angles.map((_, i) => (
              <div
                key={i}
                ref={(n) => {
                  cards.current[i] = n;
                }}
                className="theft-card"
                style={{ ...cardBox(lay), transform: 'rotate(0deg)' }}
              >
                <CardArt r={theft.cards?.[i]} />
              </div>
            ))}
          </div>
          <div ref={reach} className="theft-reach" style={{ transform: `${tf(lay.grip)} rotate(${lay.theta}deg) translateY(${lay.away}px)`, opacity: 0 }}>
            <div className="theft-hand" style={handBox(lay, 92, 30)}>
              <SpectralHand player={thief} />
            </div>
          </div>
        </>
      )}
      <p className="theft-caption" aria-live="polite">
        {caption}
      </p>
    </div>
  );
}

/*
 * A hand reaching over the table from a seat. Its sleeve does not end: it thins
 * into a spectre of the player's colour, a glow behind it that trails back
 * toward the seat and wisps drifting off it. Drawn in the hand's own 200 × 300
 * box; the glow and the wisps run on past its foot.
 */
const PLUME = 'M58 205 C80 196 120 196 142 205 C158 250 170 300 162 342 C152 384 122 414 100 436 C78 414 48 384 38 342 C30 300 42 250 58 205 Z';
const WISPS = [
  'M68 262 C60 296 76 322 64 354 C57 374 70 392 62 410',
  'M100 276 C110 308 92 334 104 366 C111 388 96 404 103 424',
  'M132 260 C142 294 124 320 137 350 C144 370 131 388 139 404',
];

export function SpectralHand({ player }: { player: Player }) {
  const id = useId();
  const glow = mix(player.color, '#ffffff', 0.35);
  return (
    <>
      <svg className="spectre behind" viewBox="0 0 200 300" aria-hidden>
        <defs>
          <linearGradient id={`${id}p`} x1="0" y1="196" x2="0" y2="436" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor={glow} stopOpacity={0.7} />
            <stop offset="40%" stopColor={player.color} stopOpacity={0.45} />
            <stop offset="100%" stopColor={player.color} stopOpacity={0} />
          </linearGradient>
          <filter id={`${id}b`} x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation={11} />
          </filter>
        </defs>
        <path className="spectre-plume" d={PLUME} fill={`url(#${id}p)`} filter={`url(#${id}b)`} />
      </svg>
      <CovenHand coven={player.coven} color={player.color} />
      <svg className="spectre front" viewBox="0 0 200 300" aria-hidden>
        <defs>
          {/* The sleeve lights up as it thins away. */}
          <linearGradient id={`${id}v`} x1="0" y1="200" x2="0" y2="300" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor={glow} stopOpacity={0} />
            <stop offset="45%" stopColor={glow} stopOpacity={0.32} />
            <stop offset="90%" stopColor={glow} stopOpacity={0} />
          </linearGradient>
          <filter id={`${id}s`} x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation={5} />
          </filter>
          <filter id={`${id}w`} x="-50%" y="-20%" width="200%" height="140%">
            <feGaussianBlur stdDeviation={1.6} />
          </filter>
        </defs>
        <path d={SLEEVE} fill={`url(#${id}v)`} filter={`url(#${id}s)`} className="spectre-veil" />
        <g stroke={glow} strokeWidth={3.2} strokeLinecap="round" fill="none" filter={`url(#${id}w)`}>
          {WISPS.map((d, i) => (
            <path key={i} d={d} className="spectre-wisp" style={{ animationDelay: `${i * -0.8}s` }} />
          ))}
        </g>
      </svg>
    </>
  );
}
