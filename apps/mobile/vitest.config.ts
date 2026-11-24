import { defineConfig } from 'vitest/config'

// Only the app's own logic: screens are tested end to end with Maestro
export default defineConfig({ test: { include: ['tests/**/*.test.ts'] } })
