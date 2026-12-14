import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  base: mode === 'static' ? process.env.PAGES_BASE_PATH || '/' : '/',
  plugins: [react(), tailwindcss()],
  build: {
    // The static build (browser engine, ADR 0009) goes to its own folder, so both builds can coexist.
    outDir: mode === 'static' ? 'dist-static' : 'dist',
    rolldownOptions: { input: ['index.html', 'entyre/index.html'] },
    // ECharts (~550 kB) is its own lazily loaded chunk; don't warn about it.
    chunkSizeWarningLimit: 600,
  },
  server: {
    // The FastAPI backend (see ../backend); same-origin in dev, so no CORS needed.
    // Not for the static build: it must never reach a server (a wrong build then fails visibly).
    proxy: mode === 'static' ? undefined : { '/api': 'http://127.0.0.1:8000' },
  },
}))
