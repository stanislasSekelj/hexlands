import { RESOURCE_INFO } from '../content';
import { bagEntries, type Resource, type ResourceBag } from '../engine';

/** Hand-drawn resource glyphs (emoji fonts vary too much across systems). */
const PATHS: Record<Resource, React.ReactNode> = {
  wandwood: (
    <>
      <path d="M5 19 L18 5" strokeWidth={2.6} strokeLinecap="round" />
      <path d="M11 13 L8 8 M14 10 L18 11" strokeWidth={1.6} strokeLinecap="round" />
      <circle cx={18.5} cy={4.5} r={1.6} fill="currentColor" stroke="none" />
    </>
  ),
  runestone: (
    <>
      <path d="M5 19 L4 9 L9 4 L17 5 L20 12 L18 19 Z" strokeWidth={1.6} strokeLinejoin="round" fill="currentColor" fillOpacity={0.25} />
      <path d="M10 8 L12 12 L14 8 M12 12 L12 16" strokeWidth={1.6} strokeLinecap="round" />
    </>
  ),
  feathers: (
    <>
      <path d="M6 20 C6 11 11 5 19 4 C18 12 13 17 6 20 Z" strokeWidth={1.5} fill="currentColor" fillOpacity={0.25} />
      <path d="M6 20 L15 9" strokeWidth={1.4} strokeLinecap="round" />
    </>
  ),
  herbs: (
    <>
      <path d="M12 21 L12 9" strokeWidth={1.6} strokeLinecap="round" />
      <path d="M12 13 C7 13 5 9 5 6 C9 6 12 8 12 13 Z M12 11 C17 11 19 7 19 4 C15 4 12 6 12 11 Z" strokeWidth={1.4} fill="currentColor" fillOpacity={0.3} />
    </>
  ),
  crystals: (
    <>
      <path d="M12 2 L16 9 L12 22 L8 9 Z" strokeWidth={1.5} strokeLinejoin="round" fill="currentColor" fillOpacity={0.3} />
      <path d="M8 9 L16 9 M12 2 L12 22" strokeWidth={1} />
      <path d="M17 11 L20 14 L18 20 L15 15 Z" strokeWidth={1.2} fill="currentColor" fillOpacity={0.2} />
    </>
  ),
};

/** `ink` draws the glyph in its darker paper ink. */
export function ResourceIcon({ r, size = 18, ink = false }: { r: Resource; size?: number; ink?: boolean }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      style={{ color: ink ? RESOURCE_INFO[r].ink : RESOURCE_INFO[r].color, verticalAlign: 'middle', flex: 'none' }}
      aria-label={RESOURCE_INFO[r].name}
    >
      {PATHS[r]}
    </svg>
  );
}

/** Same glyph for use inside an SVG. `ink` draws it in its darker paper ink. */
export function ResourceGlyph({ r, x, y, size, ink = false }: { r: Resource; x: number; y: number; size: number; ink?: boolean }) {
  const color = ink ? RESOURCE_INFO[r].ink : RESOURCE_INFO[r].color;
  return (
    <g transform={`translate(${x - size / 2},${y - size / 2}) scale(${size / 24})`} fill="none" stroke={color} color={color}>
      {PATHS[r]}
    </g>
  );
}

/** A price written as one ink icon per card. */
export function Cost({ cost, size = 16 }: { cost: Partial<ResourceBag>; size?: number }) {
  return (
    <span className="cost" aria-label={bagEntries(cost).map(([r, n]) => `${n} ${RESOURCE_INFO[r].name}`).join(', ')}>
      {bagEntries(cost).flatMap(([r, n]) => Array.from({ length: n }, (_, i) => <ResourceIcon key={`${r}${i}`} r={r} size={size} ink />))}
    </span>
  );
}
