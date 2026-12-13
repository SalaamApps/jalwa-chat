import { defineConfig, devices } from '@playwright/test'

// The flows run against the Compose stack (docker compose up -d --build --wait), and start the dev server for it.
// Each signs up people of its own, so they need no seeding and leave other data alone.
const API_URL = process.env.E2E_API_URL ?? 'http://localhost:3000'

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: { baseURL: 'http://localhost:5173', trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'npm run dev',
    url: 'http://localhost:5173',
    env: { VITE_API_URL: API_URL },
    reuseExistingServer: !process.env.CI,
  },
})
