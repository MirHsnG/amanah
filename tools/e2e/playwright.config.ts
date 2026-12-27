import { defineConfig } from '@playwright/test'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))

// A throwaway data folder per run: the real data/ is never touched.
const dataDir = process.env.E2E_DATA_DIR ?? mkdtempSync(join(tmpdir(), 'amanah-e2e-'))
// Workers inherit this, so specs can read the seeded demo credentials.
process.env.E2E_DATA_DIR = dataDir
const backend = resolve(here, '../../backend')
const PORT = 8765

export default defineConfig({
  testDir: './tests',
  timeout: 120_000,
  expect: { timeout: 20_000 },
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    // Edge ships with Windows, so no browser download is needed.
    channel: process.env.E2E_CHANNEL ?? 'msedge',
    viewport: { width: 1440, height: 900 },
    acceptDownloads: true,
  },
  webServer: {
    // Seed synthetic demo users first (demo mode), then serve the built frontend.
    command: `uv run amanah seed-demo && uv run amanah serve --port ${PORT}`,
    cwd: backend,
    url: `http://127.0.0.1:${PORT}/api/health`,
    reuseExistingServer: false,
    timeout: 60_000,
    env: { AMANAH_DATA_DIR: dataDir, AMANAH_DEMO_MODE: 'true' },
  },
})
