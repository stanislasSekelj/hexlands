// Hosts the game from this computer: serves the built game (dist/) and the room
// relay on one port, for friends on the same network.
//
//   npm run host              builds the game, then serves it on port 5180
//   npm run host -- 8080      on another port
//
// Nothing here knows the game. The player who opens a room in their browser
// runs it; this only hands out the page and passes the messages on.

import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { attachRelay, lanUrls } from './relay.mjs';

const dist = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const port = Number(process.argv[2] ?? process.env.PORT ?? 5180);

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error('Usage: npm run host -- [port]');
  process.exit(1);
}
if (!existsSync(join(dist, 'index.html'))) {
  console.error('There is no built game in dist/. Run "npm run host", which builds it first, or "npm run build".');
  process.exit(1);
}

/** The headers dist/_headers gives every address (public/_headers): Cloudflare reads that file, and so does this. */
function readHeaders() {
  const file = join(dist, '_headers');
  if (!existsSync(file)) return {};
  const headers = {};
  let everywhere = false;
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    if (line.startsWith('#') || line.trim() === '') continue;
    if (!/^\s/.test(line)) everywhere = line.trim() === '/*';
    else if (everywhere) {
      const colon = line.indexOf(':');
      if (colon > 0) headers[line.slice(0, colon).trim()] = line.slice(colon + 1).trim();
    }
  }
  return headers;
}
const HEADERS = readHeaders();

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.mp3': 'audio/mpeg',
  '.webm': 'video/webm',
  '.ogg': 'audio/ogg',
  '.wasm': 'application/wasm',
};

const server = createServer((request, response) => {
  for (const [name, value] of Object.entries(HEADERS)) response.setHeader(name, value);
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.writeHead(405).end();
    return;
  }
  let path;
  try {
    path = decodeURIComponent(new URL(request.url ?? '/', 'http://host').pathname);
  } catch {
    response.writeHead(400).end();
    return;
  }
  if (path === '/lan') {
    response.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    response.end(JSON.stringify(lanUrls(port)));
    return;
  }
  // Only files inside dist/ are served. Any other address gets the game's page, unless it asks for a file by name.
  let file = resolve(dist, `.${path}`);
  const inside = file === dist || file.startsWith(dist + sep);
  if (!inside || path === '/_headers' || !existsSync(file) || !statSync(file).isFile()) {
    if (extname(path)) {
      response.writeHead(404).end();
      return;
    }
    file = join(dist, 'index.html');
  }
  const hashed = file.startsWith(join(dist, 'assets') + sep);
  response.writeHead(200, {
    'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream',
    'Cache-Control': hashed ? 'public, max-age=31536000, immutable' : 'no-cache',
  });
  if (request.method === 'HEAD') response.end();
  else createReadStream(file).pipe(response);
});

attachRelay(server);

server.on('error', (e) => {
  if (e.code === 'EADDRINUSE') console.error(`Port ${port} is in use. Try another: npm run host -- ${port + 1}`);
  else console.error(e.message);
  process.exit(1);
});

server.listen(port, '0.0.0.0', () => {
  const lan = lanUrls(port);
  console.log('');
  console.log('  Hexlands is being hosted from this computer.');
  console.log('');
  console.log(`  You:      http://localhost:${port}`);
  lan.forEach((url, i) => console.log(i === 0 ? `  Friends:  ${url}   (same Wi-Fi or network)` : `       or:  ${url}`));
  if (lan.length === 0) console.log('  No network was found, so only this computer can reach it.');
  console.log('');
  console.log('  Open your address, choose the covens, and set each friend\'s seat to "a friend".');
  console.log('  Then open the room: the game gives you a link to send them.');
  console.log('');
  console.log('  If friends cannot connect: allow Node.js through Windows Firewall when asked,');
  console.log('  and check that the network is set to Private in Windows, not Public.');
  console.log('');
  console.log('  Press Ctrl+C to stop.');
});
