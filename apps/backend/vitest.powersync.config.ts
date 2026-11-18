import { defineConfig } from 'vitest/config'

// Tests against the running compose stack, with PowerSync and the real sync config. Run `docker compose up -d --build
// --wait` first. Kept out of the default run, which needs only Postgres and storage.
export default defineConfig({
  test: {
    name: 'powersync',
    include: ['tests/powersync/**/*.test.ts'],
    testTimeout: 60_000,
    fileParallelism: false,
  },
})
