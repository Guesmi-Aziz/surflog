import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

/** Every file under `dir`, recursively. */
const filesIn = (dir) => readdirSync(dir, { withFileTypes: true, recursive: true })
  .filter((e) => e.isFile()).map((e) => join(e.parentPath, e.name)).sort();

/**
 * Writes a fingerprint of the build into dist/sw.js (see VERSION in
 * public/sw.js): the bundle's file names (they contain a content hash) and the
 * content of the public files (icons, manifest), which the worker also caches.
 */
function serviceWorkerVersion() {
  let fingerprint = '';
  let outDir = 'dist';
  let publicDir = 'public';
  return {
    name: 'surflog-sw-version',
    apply: 'build',
    configResolved(config) {
      outDir = join(config.root, config.build.outDir);
      publicDir = config.publicDir;
    },
    generateBundle(_options, bundle) {
      const hash = createHash('sha256').update(Object.keys(bundle).sort().join('|'));
      for (const file of filesIn(publicDir)) hash.update(relative(publicDir, file)).update(readFileSync(file));
      fingerprint = hash.digest('hex').slice(0, 10);
    },
    closeBundle() {
      const file = join(outDir, 'sw.js');
      writeFileSync(file, readFileSync(file, 'utf8').replace('__BUILD__', fingerprint));
    },
  };
}

// /api is forwarded to the back-end, in dev and in `vite preview` (no CORS, no env file needed).
const proxy = { '/api': process.env.API_PROXY_TARGET ?? 'http://localhost:3000' };

export default defineConfig({
  plugins: [react(), serviceWorkerVersion()],
  server: { proxy },
  preview: { proxy },
});
