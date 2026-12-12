// Seeded PRNG (mulberry32). The state is a single int stored in GameState, so
// the whole game is deterministic and replayable from (seed, actions).

export function nextFloat(holder: { rngState: number }): number {
  holder.rngState = (holder.rngState + 0x6d2b79f5) | 0;
  let t = holder.rngState;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function nextInt(holder: { rngState: number }, maxExclusive: number): number {
  return Math.floor(nextFloat(holder) * maxExclusive);
}

export function shuffle<T>(holder: { rngState: number }, items: T[]): T[] {
  const a = items.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = nextInt(holder, i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function randomSeed(): number {
  return Math.floor(Math.random() * 2 ** 31);
}
