import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// The P6 UI is served by the start-axioren.mjs gateway on a fixed port and
// talks to the bridge exclusively through the same-origin `/api` proxy, so no
// dev-server proxy or absolute bridge origin is baked into the bundle.
export default defineConfig({
  plugins: [react()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: true,
  },
  server: {
    host: '127.0.0.1',
    port: 5186,
    strictPort: true,
  },
})