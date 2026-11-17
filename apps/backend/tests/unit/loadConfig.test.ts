import { describe, expect, it } from 'vitest'

import loadConfig from '../../src/loadConfig.ts'

describe('loadConfig', () => {
  it('should apply defaults when only the required settings are given', () => {
    const config = loadConfig({ DATABASE_URL: 'postgres://localhost/jalwa' })

    expect(config.PORT).toBe(3000)
    expect(config.NODE_ENV).toBe('development')
  })

  it('should name every invalid setting', () => {
    expect(() => loadConfig({ PORT: 'abc' })).toThrow(/DATABASE_URL[\s\S]*PORT|PORT[\s\S]*DATABASE_URL/)
  })
})
