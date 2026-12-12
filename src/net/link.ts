// One connection to the relay that keeps itself alive: it notices when the
// other end has gone quiet, and connects again until told to stop.

import { CLOSED } from './wire';

export interface LinkEvents {
  /** Connected, the first time and after every reconnection. */
  open(): void;
  message(m: unknown): void;
  /**
   * The connection ended. `code` is the relay's reason when it gave one (see
   * CLOSED). When `final` is false another attempt is already on its way.
   */
  down(code: number, final: boolean): void;
}

export interface Link {
  /** Sends a message if connected. One sent while the line is down is lost: whoever sends says where things stand again once it opens. */
  send(message: unknown): void;
  close(): void;
}

const FINAL: number[] = Object.values(CLOSED);
const PING_MS = 25_000;
const RETRY_MS = [400, 1000, 2000, 4000, 8000];

export function openLink(url: string, events: LinkEvents): Link {
  let socket: WebSocket | null = null;
  let stopped = false;
  let tries = 0;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let beat: ReturnType<typeof setInterval> | undefined;
  let unanswered = false;

  const connect = () => {
    const ws = new WebSocket(url);
    socket = ws;
    ws.onopen = () => {
      tries = 0;
      unanswered = false;
      // A ping nobody answered by the time the next is due means the line is dead, whatever the socket says.
      beat = setInterval(() => {
        if (unanswered) return ws.close();
        unanswered = true;
        ws.send('ping');
      }, PING_MS);
      events.open();
    };
    ws.onmessage = (e) => {
      if (socket !== ws || typeof e.data !== 'string') return;
      unanswered = false;
      if (e.data === 'pong') return;
      let m: unknown;
      try {
        m = JSON.parse(e.data);
      } catch {
        return;
      }
      events.message(m);
    };
    ws.onclose = (e) => {
      if (socket !== ws) return;
      clearInterval(beat);
      socket = null;
      if (stopped) return;
      const final = FINAL.includes(e.code);
      if (!final) {
        retry = setTimeout(connect, RETRY_MS[Math.min(tries, RETRY_MS.length - 1)]);
        tries++;
      }
      events.down(e.code, final);
    };
  };
  connect();

  return {
    send(message) {
      if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
    },
    close() {
      stopped = true;
      clearTimeout(retry);
      clearInterval(beat);
      socket?.close();
      socket = null;
    },
  };
}
