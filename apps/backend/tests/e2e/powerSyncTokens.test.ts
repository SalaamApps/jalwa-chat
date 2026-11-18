import { createLocalJWKSet, jwtVerify } from 'jose'
import { describe, expect, it } from 'vitest'

import createTestApp from '../harness/createTestApp.ts'
import setupTestDatabase from '../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

describe('PowerSync tokens over HTTP', () => {
  it('should sign a token that the published key verifies, for the signed-in user', async () => {
    const { request, signIn } = createTestApp(testDatabase)
    const token = await signIn('tokens@example.com')
    const me = (await (await request('GET', '/me', { token })).json()) as { user: { id: string } }

    const tokenResponse = await request('GET', '/sync/token', { token })
    const jwksResponse = await request('GET', '/sync/jwks.json')

    expect(tokenResponse.status).toBe(200)
    expect(jwksResponse.status).toBe(200)
    const issued = (await tokenResponse.json()) as { token: string; expiresAt: string; powerSyncUrl: string }
    const jwks = (await jwksResponse.json()) as Parameters<typeof createLocalJWKSet>[0]
    expect(jwks.keys).toHaveLength(1)
    expect(jwks.keys[0]).not.toHaveProperty('d')
    expect(issued.powerSyncUrl).toBe('http://localhost:8080')

    const { payload, protectedHeader } = await jwtVerify(issued.token, createLocalJWKSet(jwks), {
      audience: 'powersync',
    })
    expect(protectedHeader).toMatchObject({ alg: 'EdDSA', kid: 'jalwa-test' })
    expect(payload.sub).toBe(me.user.id)
    const expiresAtSeconds = Math.floor(new Date(issued.expiresAt).getTime() / 1000)
    expect(payload.exp).toBe(expiresAtSeconds)
    expect(payload.iat).toBe(expiresAtSeconds - 5 * 60)
  })

  it('should refuse a token without a session', async () => {
    const { request } = createTestApp(testDatabase)

    const response = await request('GET', '/sync/token')

    expect(response.status).toBe(401)
  })
})
