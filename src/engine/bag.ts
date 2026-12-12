import { RESOURCES, type Resource, type ResourceBag } from './types';

export function emptyBag(): ResourceBag {
  return { wandwood: 0, runestone: 0, feathers: 0, herbs: 0, crystals: 0 };
}

export function bagOf(partial: Partial<ResourceBag>): ResourceBag {
  return { ...emptyBag(), ...partial };
}

export function bagTotal(bag: Partial<ResourceBag>): number {
  return RESOURCES.reduce((sum, r) => sum + (bag[r] ?? 0), 0);
}

export function hasAll(have: ResourceBag, need: Partial<ResourceBag>): boolean {
  return RESOURCES.every((r) => have[r] >= (need[r] ?? 0));
}

/** Moves resources from one bag to another (mutates both). */
export function transfer(from: ResourceBag, to: ResourceBag, amount: Partial<ResourceBag>): void {
  for (const r of RESOURCES) {
    const n = amount[r] ?? 0;
    from[r] -= n;
    to[r] += n;
  }
}

export function isValidBag(bag: Partial<ResourceBag>): boolean {
  return RESOURCES.every((r) => {
    const n = bag[r] ?? 0;
    return Number.isInteger(n) && n >= 0;
  });
}

export function bagEntries(bag: Partial<ResourceBag>): [Resource, number][] {
  return RESOURCES.map((r) => [r, bag[r] ?? 0] as [Resource, number]).filter(([, n]) => n > 0);
}
