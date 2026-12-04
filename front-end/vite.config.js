import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

/** Writes a fingerprint of the build into dist/sw.js (see VERSION in public/sw.js). */
function serviceWorkerVersion() {
  let fingerprint = '';
  let outDir = 'dist';
  return {
    name: 'surflog-sw-version',
    apply: 'build',
    configResolved(config) { outDir = join(config.root, config.build.outDir); },
    generateBundle(_options, bundle) {
      fingerprint = createHash('sha256').update(Object.keys(bundle).sort().join('|')).digest('hex').slice(0, 10);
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
