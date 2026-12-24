import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'
import { localData } from './dev-data.ts'

export default defineConfig({
  plugins: [react(), localData(fileURLToPath(new URL('../data', import.meta.url)))],
  // Relative asset paths, so the built site works under any sub-path
  // (GitHub Pages serves it from /pearl/). Routing uses the URL hash.
  base: './',
  worker: {
    // Workers are ES modules so they can import the WASM glue code.
    format: 'es',
  },
  optimizeDeps: {
    // Pre-bundling would separate SQLite's code from the .wasm file next to it.
    exclude: ['@sqlite.org/sqlite-wasm'],
  },
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
})
