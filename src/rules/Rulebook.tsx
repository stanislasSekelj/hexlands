// The book of rules, open on the table. Two pages face each other; a leaf
// turns over to the next spread. On a narrow screen one page shows at a time.
// The book is laid out at a fixed size and scaled to the window, as a printed
// page would be, so every page breaks where it was set.

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { TableSurface } from '../ui/table/TableSurface';
import { BACK_MATTER, CHAPTERS, PAGES, type PageDef } from './pages';
import { Flourish, TurningContext } from './parts';

export const PAGE_W = 600;
export const PAGE_H = 840;
/** The leather boards stand out this far around the pages. */
const BOARD = 22;
/** Room around the book for the tabs and the controls under it. */
const MARGIN_X = 64;
const MARGIN_Y = 96;
const TURN_MS = 760;

const indexOf = (key: string) => PAGES.findIndex((p) => p.key === key);
const folio = (i: number) => i + 1;

const TABS = [
  ...CHAPTERS.map((c) => ({ label: c.tab, title: `${c.title}`, page: indexOf(c.page), numeral: roman(c.n) })),
  ...BACK_MATTER.map((b) => ({ label: b.tab, title: b.title, page: indexOf(b.page), numeral: '' })),
];

function roman(n: number): string {
  return ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'][n - 1] ?? String(n);
}

function useMedia(query: string): boolean {
  const [on, setOn] = useState(() => matchMedia(query).matches);
  useEffect(() => {
    const m = matchMedia(query);
    const change = () => setOn(m.matches);
    m.addEventListener('change', change);
    return () => m.removeEventListener('change', change);
  }, [query]);
  return on;
}

/** Two pages side by side when the window is wide enough for them to be read. */
const useTwoUp = () => useMedia('(min-width: 900px) and (min-aspect-ratio: 1/1)');
/** On a phone the thumb tabs give their margin back to the page; Contents still finds every chapter. */
const useNarrow = () => useMedia('(max-width: 640px)');

function useScale(bookW: number, bookH: number, marginX: number): number {
  const [scale, setScale] = useState(1);
  useLayoutEffect(() => {
    const fit = () => {
      const s = Math.min((innerWidth - 16) / (bookW + marginX * 2), (innerHeight - 8) / (bookH + MARGIN_Y));
      setScale(Math.max(0.3, Math.min(s, 1.6)));
    };
    fit();
    addEventListener('resize', fit);
    return () => removeEventListener('resize', fit);
  }, [bookW, bookH, marginX]);
  return scale;
}

const readHash = (): number => {
  const m = /page-(\d+)/.exec(location.hash);
  const i = m ? Number(m[1]) - 1 : 0;
  return Math.min(Math.max(0, i), PAGES.length - 1);
};

const stillMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

interface Turning {
  dir: 1 | -1;
  /** The first page shown once the leaf has fallen. */
  to: number;
}

export function Rulebook() {
  const twoUp = useTwoUp();
  const span = twoUp ? 2 : 1;
  // The first page in view: even when two pages show.
  const [at, setAt] = useState(readHash);
  const first = twoUp ? at - (at % 2) : at;
  const [turning, setTurning] = useState<Turning | null>(null);
  const bookW = PAGE_W * span + BOARD * 2;
  const bookH = PAGE_H + BOARD * 2;
  const narrow = useNarrow();
  const marginX = narrow ? 0 : MARGIN_X;
  const scale = useScale(bookW, bookH, marginX);

  const go = useCallback(
    (target: number) => {
      const to = Math.min(Math.max(0, twoUp ? target - (target % 2) : target), PAGES.length - span);
      if (to === first || turning) return;
      if (stillMotion()) {
        setAt(to);
        return;
      }
      setTurning({ dir: to > first ? 1 : -1, to });
    },
    [first, turning, twoUp, span],
  );

  useEffect(() => {
    if (!turning) return;
    const done = setTimeout(() => {
      setAt(turning.to);
      setTurning(null);
    }, TURN_MS);
    return () => clearTimeout(done);
  }, [turning]);

  // The page in view is kept in the address, so a link or a reload opens it again.
  useEffect(() => {
    history.replaceState(null, '', first === 0 ? location.pathname + location.search : `#page-${folio(first)}`);
  }, [first]);
  useEffect(() => {
    const on = () => setAt(readHash());
    addEventListener('hashchange', on);
    return () => removeEventListener('hashchange', on);
  }, []);

  const next = useCallback(() => go(first + span), [go, first, span]);
  const prev = useCallback(() => go(first - span), [go, first, span]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key === 'ArrowRight' || e.key === 'PageDown') next();
      else if (e.key === 'ArrowLeft' || e.key === 'PageUp') prev();
      else if (e.key === 'Home') go(0);
      else if (e.key === 'End') go(PAGES.length - 1);
      else return;
      e.preventDefault();
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, [next, prev, go]);

  // A swipe across the book turns it, on a touch screen.
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const onPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType !== 'mouse') swipe.current = { x: e.clientX, y: e.clientY };
  };
  const onPointerUp = (e: React.PointerEvent) => {
    const s = swipe.current;
    swipe.current = null;
    if (!s) return;
    const dx = e.clientX - s.x;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(e.clientY - s.y) * 1.5) (dx < 0 ? next : prev)();
  };

  // What lies flat on the book, and what turns over it.
  const page = (i: number, turningLeaf = false) => <Page index={i} side={twoUp ? (i % 2 === 0 ? 'left' : 'right') : 'right'} onGo={go} turning={turningLeaf} />;
  let flat: [number | null, number | null];
  let leaf: { front: number | null; back: number | null; on: 'left' | 'right'; dir: 1 | -1 } | null = null;
  if (twoUp) {
    flat = [first, first + 1];
    if (turning) {
      const t = turning.to;
      if (turning.dir === 1) {
        flat = [first, t + 1];
        leaf = { front: first + 1, back: t, on: 'right', dir: 1 };
      } else {
        flat = [t, first + 1];
        leaf = { front: first, back: t + 1, on: 'left', dir: -1 };
      }
    }
  } else {
    flat = [null, turning && turning.dir === 1 ? turning.to : first];
    if (turning) leaf = turning.dir === 1 ? { front: first, back: null, on: 'right', dir: 1 } : { front: turning.to, back: null, on: 'right', dir: -1 };
  }

  const lastFirst = PAGES.length - span;
  const shownTo = Math.min(first + span, PAGES.length);
  const where = span === 2 ? `Pages ${folio(first)} and ${folio(first + 1)} of ${PAGES.length}` : `Page ${folio(first)} of ${PAGES.length}`;

  return (
    <div className="rules-room">
      <TableSurface />
      <div className="stage" style={{ width: bookW + marginX * 2, height: bookH + MARGIN_Y, transform: `translate(-50%, -50%) scale(${scale})` }}>
        <div
          className={`book ${twoUp ? 'two-up' : 'one-up'} ${turning ? 'is-turning' : ''}`}
          style={{ width: bookW, height: bookH, left: marginX }}
          onPointerDown={onPointerDown}
          onPointerUp={onPointerUp}
        >
          <div className="boards" aria-hidden />
          <div className="ribbon" aria-hidden />
          {!narrow && <Tabs first={first} span={span} onGo={go} />}
          <div className="leaves" style={{ left: BOARD, top: BOARD, width: PAGE_W * span, height: PAGE_H }}>
            {twoUp && <div className="stack stack-left" style={{ width: Math.max(2, (first / PAGES.length) * 14) }} aria-hidden />}
            <div className="stack stack-right" style={{ width: Math.max(2, ((PAGES.length - shownTo) / PAGES.length) * 14) }} aria-hidden />
            {twoUp && flat[0] !== null && <div className="slot left">{page(flat[0])}</div>}
            {flat[1] !== null && <div className="slot right">{page(flat[1])}</div>}
            {twoUp && <div className="gutter" aria-hidden />}
            {leaf && (
              <div className={`leaf on-${leaf.on} ${leaf.dir === 1 ? 'forward' : 'back'} ${twoUp ? '' : 'single'}`} style={{ animationDuration: `${TURN_MS}ms` }} aria-hidden>
                <div className="face front">{leaf.front !== null ? page(leaf.front, true) : <BlankPage />}</div>
                <div className="face back">{leaf.back !== null ? page(leaf.back, true) : <BlankPage />}</div>
              </div>
            )}
            {first > 0 && (
              <button className="corner corner-left" aria-label="Turn back a page" onClick={prev}>
                <span />
              </button>
            )}
            {first < lastFirst && (
              <button className="corner corner-right" aria-label="Turn the page" onClick={next}>
                <span />
              </button>
            )}
          </div>
        </div>
        <nav className="turners" style={{ top: bookH + 14 }} aria-label="Pages">
          <button onClick={prev} disabled={first === 0}>
            <Arrow dir={-1} /> Back
          </button>
          <button className="contents-link" onClick={() => go(indexOf('contents'))}>
            Contents
          </button>
          <span className="where" aria-live="polite">
            {where}
          </span>
          <button onClick={next} disabled={first >= lastFirst}>
            Turn <Arrow dir={1} />
          </button>
        </nav>
      </div>
    </div>
  );
}

function Arrow({ dir }: { dir: 1 | -1 }) {
  return (
    <svg width={22} height={12} viewBox="0 0 22 12" aria-hidden style={{ transform: dir === -1 ? 'scaleX(-1)' : undefined }}>
      <path d="M1 6 C7 5 13 6.5 20 6 M15 1.5 C16.5 3.5 18.5 5 21 6 C18.5 7 16.5 8.5 15 10.5" fill="none" stroke="currentColor" strokeWidth={1.4} strokeLinecap="round" />
    </svg>
  );
}

/** The thumb index: a tab for each chapter, on the side of the book its first page lies. */
function Tabs({ first, span, onGo }: { first: number; span: number; onGo: (i: number) => void }) {
  return (
    <div className="tabs">
      {TABS.map((t, k) => {
        // A tab sticks out on the side where its page lies: turned over to the left, or still to come.
        const turned = t.page <= first;
        const here = t.page >= first && t.page < first + span;
        return (
          <button
            key={t.label}
            className={`tab ${turned ? 'on-left' : 'on-right'} ${here ? 'here' : ''}`}
            style={{ top: BOARD + 64 + k * 68 }}
            title={t.title}
            aria-label={`${t.title}, page ${folio(t.page)}`}
            onClick={() => onGo(t.page)}
          >
            {t.numeral && <span className="numeral">{t.numeral}</span>}
            <span className="label">{t.label}</span>
          </button>
        );
      })}
    </div>
  );
}

function BlankPage() {
  return <div className="page blank" />;
}

interface PageProps {
  index: number;
  side: 'left' | 'right';
  onGo: (i: number) => void;
  turning: boolean;
}

function Page({ index, side, onGo, turning }: PageProps) {
  const def: PageDef = PAGES[index];
  const body: ReactNode = def.key === 'contents' ? <Contents onGo={onGo} /> : def.body();
  return (
    <TurningContext.Provider value={turning}>
      <article className={`page ${side} ${def.bare ? 'bare' : ''} ${def.className ?? ''}`} aria-label={`Page ${folio(index)}`} data-page={def.key}>
        {!def.bare && <p className="running-head">{side === 'left' ? 'Hexlands' : def.head}</p>}
        <div className="page-body">{body}</div>
        {!def.bare && <p className="folio">{folio(index)}</p>}
      </article>
    </TurningContext.Provider>
  );
}

function Contents({ onGo }: { onGo: (i: number) => void }) {
  const line = (key: string, label: ReactNode, title: string, numeral?: string) => (
    <li key={key}>
      <button onClick={() => onGo(indexOf(key))}>
        {numeral && <span className="numeral">{numeral}</span>}
        <span className="title">{title}</span>
        {label}
        <span className="leader" />
        <span className="num">{folio(indexOf(key))}</span>
      </button>
    </li>
  );
  const sections: Record<string, { key: string; title: string }[]> = {
    valley: [
      { key: 'table', title: 'The table at a glance' },
      { key: 'land', title: 'The land and what it yields' },
    ],
    setup: [{ key: 'first-towers', title: 'The pacts are dealt; the first Towers' }],
    turn: [
      { key: 'wake', title: 'The tiles wake' },
      { key: 'surge', title: 'The Wild Surge' },
    ],
    build: [{ key: 'points', title: 'Points and awards' }],
    scrolls: [{ key: 'cauldron', title: 'The Cauldron' }],
    winning: [{ key: 'tally', title: 'The final tally' }],
  };
  return (
    <>
      <h2 className="contents-title">Contents</h2>
      <Flourish />
      <ol className="contents">
        {CHAPTERS.map((c) => (
          <li key={c.page} className="chapter-line">
            <ol>
              {line(c.page, null, c.title, roman(c.n))}
              {(sections[c.page] ?? []).map((s) => (
                <li key={s.key} className="sub">
                  <button onClick={() => onGo(indexOf(s.key))}>
                    <span className="title">{s.title}</span>
                    <span className="leader" />
                    <span className="num">{folio(indexOf(s.key))}</span>
                  </button>
                </li>
              ))}
            </ol>
          </li>
        ))}
        {BACK_MATTER.map((b) => (
          <li key={b.page} className="chapter-line back-matter">
            <ol>{line(b.page, null, b.title)}</ol>
          </li>
        ))}
      </ol>
    </>
  );
}
