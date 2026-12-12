import type { applyAction } from '../../src/engine/game';

export type Reducer = typeof applyAction;

/** What scripts/run.mjs hands to a script's `main`. */
export interface Host {
  /** The Node version, for report headers. */
  node: string;
  /** Reads a file of numbers written by `writeNumbers`. */
  readNumbers(path: string): Float32Array;
  writeNumbers(path: string, numbers: Float32Array): void;
}

/** Thrown for bad command-line arguments: the runner prints the message without a stack trace. */
export class UsageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UsageError';
  }
}
