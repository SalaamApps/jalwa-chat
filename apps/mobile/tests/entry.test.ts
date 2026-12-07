import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

describe('index.ts', () => {
  // A push can start the app without its screens, and a reply from the notification makes its id with uuid, which
  // needs crypto.getRandomValues; Node has it, so only this order shows a test the polyfill comes first
  it('should give Hermes crypto before the Android push task loads', () => {
    const imports = [
      ...readFileSync(new URL('../index.ts', import.meta.url), 'utf8').matchAll(/^import '(.+)'$/gm),
    ].map((match) => match[1])

    expect(imports.indexOf('react-native-get-random-values')).toBe(0)
    expect(imports).toContain('./src/notifications/androidPushTask.ts')
  })
})
