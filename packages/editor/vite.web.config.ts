import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// The renderer alone, in a browser. Saving and opening files need Electron, so they are
// disabled here; everything on the canvas works.
export default defineConfig({
  root: 'src/renderer',
  plugins: [react()],
  server: { port: 5174, strictPort: true },
})
