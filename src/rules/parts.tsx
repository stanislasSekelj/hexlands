// The printed parts of the book: chapter heads, plates, margin notes and the
// pen-drawn rules between sections. Pages are composed from these in pages.tsx.

import { createContext, useContext, useEffect, useRef, type ReactNode } from 'react';
import { TERRAIN_INFO } from '../content';
import type { Terrain } from '../engine';
import { Manicule } from '../ui/ledger/InkIcons';

/** Media for the book's plates, served from public/rules/media. */
export const media = (file: string) => `${import.meta.env.BASE_URL}rules/media/${file}`;

/**
 * True inside the leaf that is being turned. A turning page shows its plates'
 * posters, not their films: the same page is on the table underneath.
 */
export const TurningContext = createContext(false);

const ORDINALS = ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth', 'Ninth', 'Tenth'];

/** A chapter's opening: "The Third Chapter", its title, and a flourish. */
export function Chapter({ n, title }: { n: number; title: string }) {
  return (
    <header className="chapter">
      <p className="chapter-n">The {ORDINALS[n - 1]} Chapter</p>
      <h2>{title}</h2>
      <Flourish />
    </header>
  );
}

/** A pen flourish under a heading. */
export function Flourish({ wide = false }: { wide?: boolean }) {
  return (
    <svg className={`flourish ${wide ? 'wide' : ''}`} viewBox="0 0 240 16" aria-hidden>
      <path d="M4 8 C40 8 70 3 104 8 C112 9 116 12 120 12 C124 12 128 9 136 8 C170 3 200 8 236 8" fill="none" stroke="currentColor" strokeWidth={1.1} strokeLinecap="round" />
      <path d="M120 3.5 L123.5 8 L120 12.5 L116.5 8 Z" fill="currentColor" />
      <circle cx={100} cy={8} r={1.3} fill="currentColor" />
      <circle cx={140} cy={8} r={1.3} fill="currentColor" />
    </svg>
  );
}

/** A small printer's ornament that closes a section. */
export function Fleuron() {
  return (
    <svg className="fleuron" viewBox="0 0 60 20" aria-hidden>
      <path
        d="M30 3 C33 7 37 9 42 9 C38 11 35 13 30 17 C25 13 22 11 18 9 C23 9 27 7 30 3 Z"
        fill="currentColor"
        opacity={0.85}
      />
      <path d="M4 10 H16 M44 10 H56" stroke="currentColor" strokeWidth={0.9} strokeLinecap="round" />
    </svg>
  );
}

/** A note in the margin, marked with a scribe's pointing hand. */
export function Note({ children }: { children: ReactNode }) {
  return (
    <aside className="note">
      <Manicule size={22} />
      <p>{children}</p>
    </aside>
  );
}

interface PlateProps {
  /** The plate's number, in Roman numerals. */
  n: string;
  caption: ReactNode;
  /** A still image, or the poster of a film. */
  img: string;
  /** A short silent film that plays in a loop. */
  film?: string;
  alt: string;
  /** width / height of the picture */
  ratio: number;
  /** How much of the text column the plate takes. */
  width?: number;
  float?: 'left' | 'right';
  children?: ReactNode;
}

/** A plate: a picture or a short film of the game, framed, with its caption. */
export function Plate({ n, caption, img, film, alt, ratio, width = 1, float, children }: PlateProps) {
  return (
    <figure className={`plate ${float ? `float-${float}` : ''}`} style={{ width: `${width * 100}%` }}>
      <div className="plate-frame" style={{ aspectRatio: String(ratio) }}>
        {film ? <Film src={film} poster={img} alt={alt} /> : <img src={img} alt={alt} loading="lazy" decoding="async" />}
        {children}
      </div>
      <figcaption>
        <span className="plate-n">Plate {n}.</span> {caption}
      </figcaption>
    </figure>
  );
}

const stillMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

function Film({ src, poster, alt }: { src: string; poster: string; alt: string }) {
  const turning = useContext(TurningContext);
  const ref = useRef<HTMLVideoElement>(null);
  const still = stillMotion();
  useEffect(() => {
    const video = ref.current;
    if (!video || still) return;
    video.muted = true;
    void video.play().catch(() => {});
  }, [still]);
  if (turning) return <img src={poster} alt="" />;
  return (
    <video ref={ref} src={src} poster={poster} aria-label={alt} muted loop playsInline autoPlay={!still} controls={still} preload="auto" />
  );
}

/** A small hexagon in a tile's colours, for the table of tiles. */
export function TileSwatch({ terrain, size = 26 }: { terrain: Terrain; size?: number }) {
  const t = TERRAIN_INFO[terrain];
  const pts = Array.from({ length: 6 }, (_, i) => {
    const a = (Math.PI / 3) * i - Math.PI / 2;
    return `${12 + 10.5 * Math.cos(a)},${12 + 10.5 * Math.sin(a)}`;
  }).join(' ');
  return (
    <svg className="swatch" width={size} height={size} viewBox="0 0 24 24" aria-hidden>
      <polygon points={pts} fill={t.base} stroke="#2b1d15" strokeWidth={1.2} strokeLinejoin="round" />
      <circle cx={12} cy={12} r={3} fill={t.accent} opacity={0.85} />
    </svg>
  );
}

/** A number token as printed on a tile, with its dots. */
export function Token({ n }: { n: number }) {
  const dots = 6 - Math.abs(7 - n);
  return (
    <span className={`token ${n === 6 || n === 8 ? 'red' : ''}`} aria-label={`${n}`}>
      <span>{n}</span>
      <i aria-hidden>
        {Array.from({ length: dots }, (_, k) => (
          <b key={k} />
        ))}
      </i>
    </span>
  );
}
