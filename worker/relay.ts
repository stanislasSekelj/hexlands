// The room relay as a Cloudflare Worker, for play over the internet with no
// computer of one's own left running. It speaks exactly as scripts/relay.mjs
// does (the wire is described there), so the game cannot tell the two apart.
// `npm run deploy` publishes it together with the built game (wrangler.jsonc).
//
// Each room is one Durable Object, named by the room's code. Its connections
// are held by Cloudflare while the object itself sleeps between messages, so
// a table that sits thinking costs nothing. What must outlive a sleep is kept
// outside the object's memory: who a connection is, in its tags; the host's
// key, in the object's storage.

import { DurableObject } from 'cloudflare:workers';

interface Env {
  ROOMS: DurableObjectNamespace<Room>;
}

const ROOM_PATH = /^\/room\/([A-Z0-9]{4,8})$/;
/** A host's key as the game makes it (src/net/wire.ts newSecret). An empty or short one would let anyone take the room over. */
const KEY = /^[a-z0-9]{12,64}$/;
const GUEST_LIMIT = 64 * 1024;
const HOST_LIMIT = 1024 * 1024;
/** More than a table could seat, so that people who lose a connection can come back; few enough that a room is not a broadcast. */
const MAX_GUESTS = 12;
const OPEN = 1;

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    // Only /room/* reaches this script; every other address is a file of the game (wrangler.jsonc, run_worker_first).
    const match = ROOM_PATH.exec(new URL(request.url).pathname);
    if (!match) return new Response('Not found', { status: 404 });
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return new Response('A room is a WebSocket address.', { status: 426 });
    return env.ROOMS.getByName(match[1]).fetch(request);
  },
} satisfies ExportedHandler<Env>;

function send(ws: WebSocket, message: unknown): void {
  try {
    ws.send(JSON.stringify(message));
  } catch {
    // Closing, or gone: its close is on the way and says so to whoever needs to know.
  }
}

function read(text: string, limit: number): unknown {
  if (text.length > limit) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** A connection that is closed at once with the relay's reason, which a browser can only be given this way. */
function refuse(code: number, reason: string): Response {
  const [client, server] = Object.values(new WebSocketPair());
  server.accept();
  server.close(code, reason);
  return new Response(null, { status: 101, webSocket: client });
}

export class Room extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // The heartbeat is answered without waking the room.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  // A connection's tags: its role, "c:<name>" for the connection itself, and for a guest "g:<id>", the name the host knows it by.
  private others(ws: WebSocket, tag?: string): WebSocket[] {
    const self = this.ctx.getTags(ws).find((t) => t.startsWith('c:'));
    return this.ctx.getWebSockets(tag).filter((o) => o.readyState === OPEN && !this.ctx.getTags(o).includes(self ?? ''));
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const key = await this.ctx.storage.get<string>('key');
    const name = crypto.randomUUID().slice(0, 8);
    const [client, server] = Object.values(new WebSocketPair());

    if (url.searchParams.get('role') === 'host') {
      // The first host's key is the room's: only that key may host it again, so a host can reload.
      const offered = url.searchParams.get('key') ?? '';
      if (!KEY.test(offered) || (key !== undefined && key !== offered)) return refuse(4403, 'taken');
      if (key === undefined) await this.ctx.storage.put('key', offered);
      for (const old of this.ctx.getWebSockets('host')) old.close(4409, 'replaced');
      this.ctx.acceptWebSocket(server, ['host', `c:${name}`]);
      for (const guest of this.ctx.getWebSockets('guest')) send(guest, { host: true });
    } else {
      // A room nobody has hosted does not exist.
      if (key === undefined) return refuse(4404, 'no room');
      if (this.ctx.getWebSockets('guest').length >= MAX_GUESTS) return refuse(4429, 'full');
      this.ctx.acceptWebSocket(server, ['guest', `c:${name}`, `g:${name}`]);
      send(server, { you: name, host: this.ctx.getWebSockets('host').some((h) => h.readyState === OPEN) });
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    if (typeof message !== 'string') return;
    const tags = this.ctx.getTags(ws);
    if (tags.includes('host')) {
      // { to: id, d } goes to that guest as { d }; to "*", to every guest.
      const m = read(message, HOST_LIMIT) as { to?: unknown; d?: unknown } | undefined;
      if (!m || typeof m.to !== 'string' || m.to.length > 16) return;
      const out = JSON.stringify({ d: m.d });
      for (const guest of this.ctx.getWebSockets(m.to === '*' ? 'guest' : `g:${m.to}`)) {
        try {
          guest.send(out);
        } catch {
          // Gone: see send().
        }
      }
    } else {
      // Anything a guest says goes to the host as { from: id, d }.
      const d = read(message, GUEST_LIMIT);
      const id = tags.find((t) => t.startsWith('g:'))?.slice(2);
      if (d === undefined || !id) return;
      for (const host of this.ctx.getWebSockets('host')) send(host, { from: id, d });
    }
  }

  async webSocketClose(ws: WebSocket, code: number, reason: string): Promise<void> {
    try {
      // Answering completes the close. Some codes may be received but not sent.
      if (code >= 1000 && code <= 4999 && ![1004, 1005, 1006, 1015].includes(code)) ws.close(code, reason);
      else ws.close();
    } catch {
      // Already closed from this side.
    }
    await this.left(ws);
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    await this.left(ws);
  }

  private async left(ws: WebSocket): Promise<void> {
    const tags = this.ctx.getTags(ws);
    if (tags.includes('host')) {
      // Unless another connection has taken over as host, the guests are told the host is away.
      if (this.others(ws, 'host').length === 0) for (const guest of this.others(ws, 'guest')) send(guest, { host: false });
    } else {
      const id = tags.find((t) => t.startsWith('g:'))?.slice(2);
      if (id) for (const host of this.others(ws, 'host')) send(host, { left: id });
    }
    // The last one out forgets the room, and its code is free again.
    if (this.others(ws).length === 0) await this.ctx.storage.deleteAll();
  }
}
