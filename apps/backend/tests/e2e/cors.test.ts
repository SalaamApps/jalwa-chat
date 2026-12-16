import { describe, expect, it } from 'vitest'

import createTestApp from '../harness/createTestApp.ts'
import setupTestDatabase from '../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

const WEB = { WEB_ORIGIN: 'https://web.example.com' }

describe('cors', () => {
  it('should let the web app ask before a request with a token', async () => {
    const { request } = createTestApp(testDatabase, { settings: WEB })

    const answer = await request('OPTIONS', '/me', {
      headers: {
        Origin: 'https://web.example.com',
        'Access-Control-Request-Method': 'GET',
        'Access-Control-Request-Headers': 'authorization',
      },
    })

    expect(answer.status).toBe(204)
    expect(answer.headers.get('access-control-allow-origin')).toBe('https://web.example.com')
    expect(answer.headers.get('access-control-allow-headers')).toContain('Authorization')
  })

  it('should let the web app read a refusal, so it can tell a signed-out session', async () => {
    const { request } = createTestApp(testDatabase, { settings: WEB })

    const answer = await request('GET', '/me', { headers: { Origin: 'https://web.example.com' } })

    expect(answer.status).toBe(401)
    expect(answer.headers.get('access-control-allow-origin')).toBe('https://web.example.com')
  })

  it('should let no other site read answers', async () => {
    const { request } = createTestApp(testDatabase, { settings: WEB })

    const answer = await request('GET', '/health', { headers: { Origin: 'https://evil.example.com' } })

    expect(answer.headers.get('access-control-allow-origin')).not.toBe('https://evil.example.com')
  })

  it('should let no browser page in at all without a web app', async () => {
    const { request } = createTestApp(testDatabase)

    const answer = await request('GET', '/health', { headers: { Origin: 'https://web.example.com' } })

    expect(answer.headers.get('access-control-allow-origin')).toBeNull()
  })
})
