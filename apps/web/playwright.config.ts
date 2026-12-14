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
  // Chrome's engine also stands for Edge and Chromebooks, and WebKit for Safari. Playwright's Firefox doesn't start on
  // macOS 27, so there it runs in Docker (docs/getting-started/web-app.md)
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    // One flow at a time, as its profiles share one private file system, so one flow's sweep at start could delete
    // another's database (e2e/test.ts)
    { name: 'webkit', use: { ...devices['Desktop Safari'] }, workers: 1 },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
  ],
  webServer: {
    command: 'npm run dev',
    url: 'http://localhost:5173',
    env: { VITE_API_URL: API_URL },
    reuseExistingServer: !process.env.CI,
  },
})
