import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

// The backend to proxy to. Set it to reach a stack on other ports.
const BACKEND_URL = process.env.BACKEND_URL ?? 'http://localhost:3000'
// Where signed upload URLs point, S3_PUBLIC_ENDPOINT. It sends no CORS headers either.
const STORAGE_URL = process.env.STORAGE_URL ?? 'http://localhost:9000'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  // The backend sends no CORS headers, so the app reaches it through the dev server
  server: {
    port: 5173,
    proxy: {
      '/api': { target: BACKEND_URL, ws: true, rewrite: (path) => path.replace(/^\/api/, '') },
      // changeOrigin keeps the Host header the upload URL was signed for
      '/storage': { target: STORAGE_URL, changeOrigin: true, rewrite: (path) => path.replace(/^\/storage/, '') },
    },
  },
  // PowerSync runs SQLite in a worker from its own files, which Vite must not pre-bundle
  optimizeDeps: { exclude: ['@powersync/web'] },
  worker: { format: 'es' },
})
