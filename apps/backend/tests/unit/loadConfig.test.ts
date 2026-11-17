import { describe, expect, it } from 'vitest'

import loadConfig from '../../src/loadConfig.ts'

const REQUIRED_SETTINGS = {
  DATABASE_URL: 'postgres://localhost/jalwa',
  SECRET_KEY: 'a'.repeat(32),
  SMTP_URL: 'smtp://localhost:1025',
  MAIL_FROM: 'Jalwa <hello@example.com>',
  S3_BUCKET: 'jalwa',
  S3_ACCESS_KEY_ID: 'key',
  S3_SECRET_ACCESS_KEY: 'secret',
}

describe('loadConfig', () => {
  it('should apply defaults when only the required settings are given', () => {
    const config = loadConfig(REQUIRED_SETTINGS)

    expect(config.PORT).toBe(3000)
    expect(config.NODE_ENV).toBe('development')
  })

  it('should name every invalid setting', () => {
    expect(() => loadConfig({ PORT: 'abc' })).toThrow(/DATABASE_URL[\s\S]*PORT|PORT[\s\S]*DATABASE_URL/)
  })
})
