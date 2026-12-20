import { defineConfig, type Plugin } from 'vite';
import { resolve } from 'node:path';
import { readdirSync, statSync } from 'node:fs';
import { execSync } from 'node:child_process';

// round 5: the build number (CI run number) and commit, shown on the title screen and in Settings
const gitCommit = (() => { try { return execSync('git rev-parse HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { return 'unknown'; } })();
const APP_BUILD = process.env.APP_BUILD ?? 'local';
const APP_COMMIT = (process.env.APP_COMMIT ?? gitCommit).slice(0, 7);

/** Emit a cache-first service worker that precaches every built file, so the game runs fully offline. */
function offlineSW(): Plugin {
  return {
    name: 'five-stack-sw',
    apply: 'build',
    generateBundle(_, bundle) {
      const walk = (dir: string, base = ''): string[] => readdirSync(dir).flatMap((f) => statSync(`${dir}/${f}`).isDirectory() ? walk(`${dir}/${f}`, `${base}${f}/`) : [`${base}${f}`]);
      const files = ['./', ...Object.keys(bundle).filter((f) => f !== 'viewer.html'), ...walk(resolve(__dirname, 'public'))].map((f) => (f.startsWith('.') ? f : `./${f}`));
      const version = Date.now().toString(36);
      const src = `const CACHE = 'five-stack-${version}';
const FILES = ${JSON.stringify(files)};
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true, ignoreVary: true }).then((hit) => hit || caches.match('./').then((idx) => (e.request.mode === 'navigate' && idx) ? idx : fetch(e.request))));
});`;
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: src });
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [offlineSW()],
  define: { __APP_BUILD__: JSON.stringify(APP_BUILD), __APP_COMMIT__: JSON.stringify(APP_COMMIT) },
  build: {
    target: 'es2020',
    rollupOptions: {
      input: { main: resolve(__dirname, 'index.html'), viewer: resolve(__dirname, 'viewer.html') },
    },
  },
  server: { host: true, port: 5173 },
});
