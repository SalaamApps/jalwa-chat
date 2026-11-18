import { Hono } from 'hono'
import { describe, expect, it } from 'vitest'

import type { AppEnv } from '../../../src/http/app.ts'
import getClientIp from '../../../src/http/getClientIp.ts'
import type { Config } from '../../../src/loadConfig.ts'

const readClientIp = async (trustedProxyCount: number, forwardedFor?: string) => {
  const app = new Hono<AppEnv>()
  app.use(async (c, next) => {
    c.set('config', { TRUSTED_PROXY_COUNT: trustedProxyCount } as Config)
    await next()
  })
  app.get('/', (c) => c.text(getClientIp(c)))

  const response = await app.request('/', { headers: forwardedFor ? { 'X-Forwarded-For': forwardedFor } : {} })
  return response.text()
}

describe('getClientIp', () => {
  it('should ignore X-Forwarded-For with no trusted proxy, since a client can send it', async () => {
    expect(await readClientIp(0, '1.1.1.1')).toBe('unknown')
  })

  it('should take the entry as many places from the right as there are trusted proxies', async () => {
    expect(await readClientIp(1, '203.0.113.9')).toBe('203.0.113.9')
    expect(await readClientIp(1, '1.1.1.1, 203.0.113.9')).toBe('203.0.113.9')
    expect(await readClientIp(2, '1.1.1.1, 203.0.113.9, 198.51.100.7')).toBe('203.0.113.9')
  })

  it('should fall back to the socket when the header has fewer entries than trusted proxies', async () => {
    expect(await readClientIp(2, '203.0.113.9')).toBe('unknown')
    expect(await readClientIp(1)).toBe('unknown')
  })
})
