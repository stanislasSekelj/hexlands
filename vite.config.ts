import { defineConfig, type Plugin, type PreviewServer, type ViteDevServer } from 'vite';
import react from '@vitejs/plugin-react';
import { attachRelay, lanUrls } from './scripts/relay.mjs';

/** The room relay, on the dev and preview servers too, so a room can be opened without `npm run host`. */
function rooms(): Plugin {
  const serve = (server: ViteDevServer | PreviewServer) => {
    if (server.httpServer) attachRelay(server.httpServer);
    server.middlewares.use('/lan', (_request, response) => {
      const address = server.httpServer?.address();
      response.setHeader('Content-Type', 'application/json; charset=utf-8');
      // A server that listens to this computer alone has no address a friend could use.
      const open = address && typeof address === 'object' && !['127.0.0.1', '::1'].includes(address.address);
      response.end(JSON.stringify(open ? lanUrls(address.port) : []));
    });
  };
  return { name: 'hexlands-rooms', configureServer: serve, configurePreviewServer: serve };
}

export default defineConfig({
  plugins: [react(), rooms()],
  server: { port: 5173 },
  // Two pages: the game, and the book of rules it links to (opened in a new tab).
  build: {
    rollupOptions: {
      input: { game: 'index.html', rules: 'rules.html' },
    },
  },
});
