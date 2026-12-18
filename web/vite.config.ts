import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react()],
  // Relative asset paths, so the built site works under any sub-path
  // (GitHub Pages serves it from /pearl/). Routing uses the URL hash.
  base: './',
  worker: {
    // The engine worker is an ES module so it can import the WASM glue code.
    format: 'es',
  },
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
})
