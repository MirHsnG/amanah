/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: { '/api': 'http://localhost:8000' },
  },
  build: {
    outDir: 'dist',
    // Keep the built index.html free of inline scripts so the strict CSP holds.
    modulePreload: { polyfill: false },
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    // The dev laptop has 2 cores (NFR-PERF-01): keep the worker pool small.
    maxWorkers: 2,
    testTimeout: 30_000,
  },
})
