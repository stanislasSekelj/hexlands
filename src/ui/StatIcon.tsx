// Small engraved-style glyphs for player stats, drawn to match the resource icons.

export type Stat = 'points' | 'cards' | 'scrolls' | 'potions' | 'banishes' | 'ley';

const PATHS: Record<Stat, React.ReactNode> = {
  points: <path d="M12 3 L14.2 9.2 L20.8 9.4 L15.6 13.4 L17.4 19.8 L12 16 L6.6 19.8 L8.4 13.4 L3.2 9.4 L9.8 9.2 Z" />,
  cards: (
    <>
      <rect x={4} y={6} width={10} height={14} rx={1.5} transform="rotate(-10 9 13)" />
      <rect x={10} y={4} width={10} height={14} rx={1.5} transform="rotate(8 15 11)" />
    </>
  ),
  scrolls: (
    <>
      <path d="M7 4 L18 4 C19.6 4 20 6 18.6 6.8 L17 7.6 L17 19 C17 20.2 16 21 15 21 L6 21" />
      <path d="M7 4 C5.4 4 5 6 6.4 6.8 L8 7.6 L8 19 C8 20.6 6.4 21.4 5.2 20.6" />
      <path d="M10.5 10.5 L14.5 10.5 M10.5 14 L14.5 14" />
    </>
  ),
  potions: (
    <>
      <path d="M10 4 H14 M10.6 4 V9.4 C7.6 10.4 5.8 12.8 5.8 15.6 C5.8 18.9 8.6 21 12 21 C15.4 21 18.2 18.9 18.2 15.6 C18.2 12.8 16.4 10.4 13.4 9.4 V4" />
      <path d="M7 15 C9.4 14 14.6 16 17 15" />
    </>
  ),
  banishes: (
    <>
      <path d="M5 19 L17 5 M7 5 L19 19" />
      <circle cx={17.5} cy={4.5} r={1.4} />
      <circle cx={6.5} cy={4.5} r={1.4} />
    </>
  ),
  ley: <path d="M3 15 C6 9 9 9 12 12 C15 15 18 15 21 9" />,
};

export const STAT_TITLES: Record<Stat, string> = {
  points: 'Points anyone can see',
  cards: 'Cards in hand',
  scrolls: 'Spell Scrolls held',
  potions: 'Potions ready to drink',
  banishes: 'Banishing Charms cast',
  ley: 'Longest Ley Line',
};

export function StatGlyph({ stat, size = 16 }: { stat: Stat; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinejoin="round" strokeLinecap="round" aria-hidden>
      {PATHS[stat]}
    </svg>
  );
}
