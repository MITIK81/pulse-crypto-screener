import { resolve } from 'node:path';

import { defineConfig } from 'vite';

import { seoPages } from './seo';
import { kayitSunucu } from './src/kayit-sunucu';
import { RU } from './src/locale-ru';

// Four pages: the landing at /, the terminal at /app/, the signal record at /record/ and the game at /play/. In development the browser talks to
// Vite only; the API and the market stream are proxied to the Spring Boot backend.
// PULSE_BACKEND points the dev server at another backend, e.g. the Docker stack on :8088,
// so the frontend can be worked on without starting a second copy of the Java app.
const backend = process.env.PULSE_BACKEND ?? 'http://localhost:8080';
// the backend checks the Origin of WebSocket handshakes; through the proxy it must see its own
const headers = process.env.PULSE_BACKEND ? { origin: backend } : undefined;

export default defineConfig({
  // Russian twins at /ru/ with the text in the HTML, canonical and hreflang (seo.ts)
  plugins: [
    seoPages(RU, process.env.VITE_STANDALONE === '1'),
    // the local program keeps copies of the user's data as files next to the project (src/kayit.ts)
    // the local program: pages and scripts are never served from the browser's cache, so a new build shows at once (19.12)
    { name: 'fettah-taze', configurePreviewServer: (server) => { server.middlewares.use((_req, res, next) => { res.setHeader('Cache-Control', 'no-cache'); next(); }); } },
    { name: 'fettah-kayit', configurePreviewServer: (server) => { server.middlewares.use(kayitSunucu(process.env.FETTAH_KAYIT ?? resolve(import.meta.dirname, '../../fettah-kayit'))); } },
  ],
  build: {
    rollupOptions: {
      input: {
        landing: resolve(import.meta.dirname, 'index.html'),
        app: resolve(import.meta.dirname, 'app/index.html'),
        record: resolve(import.meta.dirname, 'record/index.html'),
        play: resolve(import.meta.dirname, 'play/index.html'),
      },
    },
  },
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': { target: backend, headers },
      '/ws': { target: backend.replace(/^http/, 'ws'), ws: true, headers },
    },
  },
});
