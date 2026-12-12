// A timer for the host of a room. A browser slows the timers of a tab nobody
// is looking at, to one a second and then to one a minute, and the host's bots
// must keep playing while the host reads something else. A worker's timers are
// left alone, so the waiting is done there.

export type After = (ms: number, run: () => void) => () => void;

const plain: After = (ms, run) => {
  const timer = setTimeout(run, ms);
  return () => clearTimeout(timer);
};

function workerClock(): After | null {
  if (typeof Worker !== 'function' || typeof Blob !== 'function' || typeof URL.createObjectURL !== 'function') return null;
  try {
    const source = 'onmessage = (e) => setTimeout(() => postMessage(e.data.id), e.data.ms);';
    const worker = new Worker(URL.createObjectURL(new Blob([source], { type: 'text/javascript' })));
    const waiting = new Map<number, () => void>();
    let last = 0;
    worker.onmessage = (e: MessageEvent<number>) => {
      const run = waiting.get(e.data);
      waiting.delete(e.data);
      run?.();
    };
    return (ms, run) => {
      const id = ++last;
      waiting.set(id, run);
      worker.postMessage({ id, ms });
      return () => waiting.delete(id);
    };
  } catch {
    return null;
  }
}

let clock: After | undefined;

/** Runs `run` once, `ms` from now, also in a hidden tab. Returns a way to call it off. */
export const after: After = (ms, run) => (clock ??= workerClock() ?? plain)(ms, run);
