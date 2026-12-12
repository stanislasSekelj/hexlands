import { useEffect, useReducer } from 'react';
import type { SessionListener } from '../net/session';

/** Draws the component again whenever a room says its status has changed: who is here, whether the line is up. */
export function useRoomStatus(room: { listen(listener: SessionListener): () => void } | null): void {
  const [, again] = useReducer((n: number) => n + 1, 0);
  useEffect(() => room?.listen({ status: again }), [room]);
}
