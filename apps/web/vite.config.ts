import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { defineConfig, type Plugin } from 'vite'

// One id per build. The app carries it, and version.json names the newest, so a tab left open across a deploy can tell.
const BUILD_ID = process.env.BUILD_ID || process.env.SOURCE_COMMIT || new Date().toISOString()

const versionFile = (): Plugin => ({
  name: 'jalwa-version-file',
  generateBundle() {
    this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ buildId: BUILD_ID }) })
  },
})

export default defineConfig({
  plugins: [react(), tailwindcss(), versionFile()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  define: { 'import.meta.env.VITE_BUILD_ID': JSON.stringify(BUILD_ID) },
  server: { port: 5173, strictPort: true },
  // PowerSync runs SQLite in a worker from its own files, which Vite must not pre-bundle
  optimizeDeps: { exclude: ['@powersync/web'] },
  worker: { format: 'es' },
})
