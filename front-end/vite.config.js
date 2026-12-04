import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// /api is forwarded to the back-end, in dev and in `vite preview` (no CORS, no env file needed).
const proxy = { '/api': process.env.API_PROXY_TARGET ?? 'http://localhost:3000' };

export default defineConfig({
  plugins: [react()],
  server: { proxy },
  preview: { proxy },
});
