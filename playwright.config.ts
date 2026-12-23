import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { defineConfig, devices } from '@playwright/test'

// Acceptance tests define "done". They were written and approved with the spec,
// and are locked after that: see tests/acceptance/.
const port = 5179

export default defineConfig({
  testDir: './tests/acceptance',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? 'github' : 'list',
  use: { baseURL: `http://127.0.0.1:${port}`, trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `npx vite --port ${port} --strictPort --host 127.0.0.1 --bypass-lock`,
    url: `http://127.0.0.1:${port}`,
    // Never reuse a running server: it could be signed in to a real account with a real API key.
    reuseExistingServer: false,
    timeout: 60_000,
    // These win over .env.local: demo library, mock AI, and a ledger outside the project.
    env: {
      VITE_SUPABASE_URL: '',
      VITE_SUPABASE_PUBLISHABLE_KEY: '',
      VITE_GOOGLE_BOOKS_API_KEY: '',
      ANTHROPIC_API_KEY: '',
      HOLSTER_AI_PROVIDER: 'mock',
      HOLSTER_DATA_DIR: join(tmpdir(), 'holster-acceptance'),
    },
  },
})
