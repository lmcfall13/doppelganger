import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// `npm run dg:web` serves the page on 4001 while you work on it, and passes
// its requests to the graph server on 4000. `npm run dg` serves the built
// page from the graph server itself.
// The built page lives under /__dg/, so every other path on port 4000 can belong
// to the real app (see server/src/appProxy.ts).
export default defineConfig(({ command }) => ({
  base: command === 'build' ? '/__dg/' : '/',
  plugins: [react()],
  server: {
    port: 4001,
    strictPort: true,
    proxy: {
      '/events': 'http://127.0.0.1:4000',
      '/graph.json': 'http://127.0.0.1:4000',
      '/api': 'http://127.0.0.1:4000',
    },
  },
  // ELK's bundled build is most of the 1.8 MB, and the page is only served locally.
  build: { outDir: 'dist', emptyOutDir: true, chunkSizeWarningLimit: 2500 },
}));
