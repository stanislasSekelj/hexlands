// The room relay: it passes messages between the players of one room and knows
// nothing about the game. `npm run host` runs it beside the built game for
// play on a local network, and the dev server runs it too (vite.config.ts).
// worker/relay.ts is the same relay for Cloudflare. src/net/wire.ts describes
// what the game sends through it.
//
// A room is a WebSocket address: /room/<CODE>
//   ?role=host&key=<secret>   (12-64 of a-z0-9) the one player whose screen runs the game. The
//                             first host's key is the room's: only that key
//                             may host it again, so a host can reload.
//   ?role=guest               everyone else. A room nobody hosts does not exist.
//
// Every frame is JSON, except the heartbeat: "ping" is answered with "pong".
//   guest → relay   anything           passed to the host as { from: id, d }
//   host → relay    { to: id, d }      passed to that guest as { d }; to "*" for every guest
//   relay → guest   { you: id, host }  on joining; then { host } whenever the host comes or goes
//   relay → host    { left: id }       when a guest's connection ends
//
// Close codes: 4404 no such room, 4403 the room has another host, 4409 the
// same host connected again from somewhere else.

import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import { WebSocketServer } from 'ws';

const ROOM_PATH = /^\/room\/([A-Z0-9]{4,8})$/;
/** A host's key as the game makes it (src/net/wire.ts newSecret). An empty or short one would let anyone take the room over. */
const KEY = /^[a-z0-9]{12,64}$/;
const GUEST_LIMIT = 64 * 1024;
const HOST_LIMIT = 1024 * 1024;
/** More than a table could seat, so that people who lose a connection can come back; few enough that a room is not a broadcast. */
const MAX_GUESTS = 12;
const HEARTBEAT_MS = 30_000;

/**
 * This computer's addresses on the local network, for a port. The game asks
 * for them (at /lan) when it is opened as "localhost", an address that would
 * be no use in a link sent to a friend.
 */
export function lanUrls(port) {
  // A home network first. Virtual adapters (virtual machines, WSL) tend to sit
  // on 172.x or 192.168.56.x, where a friend's computer cannot reach them.
  const rank = (ip) => (ip.startsWith('192.168.56.') ? 3 : ip.startsWith('192.168.') ? 0 : ip.startsWith('10.') ? 1 : ip.startsWith('172.') ? 3 : 2);
  return Object.values(networkInterfaces())
    .flat()
    .filter((a) => a && a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.'))
    .map((a) => a.address)
    .sort((a, b) => rank(a) - rank(b))
    .map((ip) => `http://${ip}:${port}`);
}

/**
 * Serves rooms on an HTTP server. Upgrade requests for any other path are left
 * alone, so the server's own sockets (Vite's reload channel) keep working.
 */
export function attachRelay(server) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: HOST_LIMIT });
  /** @type {Map<string, { key: string, host: import('ws').WebSocket | null, guests: Map<string, import('ws').WebSocket> }>} */
  const rooms = new Map();

  const send = (ws, message) => {
    if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(message));
  };
  const read = (data, limit) => {
    if (data.length > limit) return undefined;
    try {
      return JSON.parse(data.toString());
    } catch {
      return undefined;
    }
  };
  const prune = (code, room) => {
    if (!room.host && room.guests.size === 0 && rooms.get(code) === room) rooms.delete(code);
  };

  function hostJoins(ws, code, key) {
    let room = rooms.get(code);
    if (!KEY.test(key) || (room && room.key !== key)) return ws.close(4403, 'taken');
    if (!room) rooms.set(code, (room = { key, host: null, guests: new Map() }));
    room.host?.close(4409, 'replaced');
    room.host = ws;
    for (const guest of room.guests.values()) send(guest, { host: true });

    ws.on('message', (data) => {
      if (data.length === 4 && data.toString() === 'ping') return ws.send('pong');
      const m = read(data, HOST_LIMIT);
      if (!m || typeof m.to !== 'string') return;
      if (m.to === '*') for (const guest of room.guests.values()) send(guest, { d: m.d });
      else if (room.guests.has(m.to)) send(room.guests.get(m.to), { d: m.d });
    });
    ws.on('close', () => {
      if (room.host !== ws) return;
      room.host = null;
      for (const guest of room.guests.values()) send(guest, { host: false });
      prune(code, room);
    });
  }

  function guestJoins(ws, code) {
    const room = rooms.get(code);
    if (!room) return ws.close(4404, 'no room');
    if (room.guests.size >= MAX_GUESTS) return ws.close(4429, 'full');
    const id = randomUUID().slice(0, 8);
    room.guests.set(id, ws);
    send(ws, { you: id, host: room.host !== null });

    ws.on('message', (data) => {
      if (data.length === 4 && data.toString() === 'ping') return ws.send('pong');
      const d = read(data, GUEST_LIMIT);
      if (d !== undefined && room.host) send(room.host, { from: id, d });
    });
    ws.on('close', () => {
      room.guests.delete(id);
      if (room.host) send(room.host, { left: id });
      prune(code, room);
    });
  }

  server.on('upgrade', (request, socket, head) => {
    const url = new URL(request.url ?? '/', 'http://relay');
    const match = ROOM_PATH.exec(url.pathname);
    if (!match) return;
    wss.handleUpgrade(request, socket, head, (ws) => {
      ws.alive = true;
      ws.on('pong', () => (ws.alive = true));
      ws.on('error', () => ws.terminate());
      if (url.searchParams.get('role') === 'host') hostJoins(ws, match[1], url.searchParams.get('key') ?? '');
      else guestJoins(ws, match[1]);
    });
  });

  // A connection that went away without closing (a laptop lid, a lost Wi-Fi) is noticed here.
  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.alive) ws.terminate();
      else {
        ws.alive = false;
        ws.ping();
      }
    }
  }, HEARTBEAT_MS);
  heartbeat.unref?.();
  const close = () => {
    clearInterval(heartbeat);
    for (const ws of wss.clients) ws.terminate();
  };
  server.on('close', close);

  return { rooms, close };
}

/**
 * A relay on a port of its own, with nothing else beside it: for the tests,
 * and for anyone who serves the game's files from somewhere else. Port 0 takes
 * any free one; the port taken is in the answer.
 */
export function serveRelay(port = 0, host = '127.0.0.1') {
  const server = createServer((_request, response) => response.writeHead(404).end());
  const relay = attachRelay(server);
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () =>
      resolve({
        port: server.address().port,
        close: () =>
          new Promise((done) => {
            relay.close();
            server.close(() => done());
          }),
      }),
    );
  });
}
