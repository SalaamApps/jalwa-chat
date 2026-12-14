import { defineConfig } from 'vitest/config'

// The web app's own logic, apart from the flows in e2e/, which Playwright runs
export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    // A fixed zone, so times read the same on every machine. London, for its clock change
    env: { TZ: 'Europe/London' },
  },
})
