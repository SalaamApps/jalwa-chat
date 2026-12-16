import { serve } from '@hono/node-server'
import type { AddressInfo } from 'node:net'
import { describe, expect, it } from 'vitest'
import { WebSocketServer } from 'ws'

import createTestApp from '../harness/createTestApp.ts'
import setupTestDatabase from '../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

const PASSCODE = '482913'

// Signs in and sets a passcode, as the web app does when a second account is added
const signInWithPasscode = async (email: string) => {
  const app = createTestApp(testDatabase)
  const token = await app.signIn(email)
  const answer = await app.request('PUT', '/me/session/passcode', { token, body: { passcode: PASSCODE } })
  const { unlockProof } = (await answer.json()) as { unlockProof: string }
  const withProof = (proof: string) => ({ token, headers: { 'X-Unlock-Proof': proof } })
  return { ...app, token, unlockProof, withProof }
}

describe('session passcode', () => {
  it('should refuse the token alone once a passcode is set, and let the proof in', async () => {
    const { request, token, unlockProof, withProof } = await signInWithPasscode('locked@example.com')

    const alone = await request('GET', '/me', { token })
    expect(alone.status).toBe(423)
    expect(((await alone.json()) as { error: { code: string } }).error.code).toBe('session_locked')
    expect((await request('GET', '/sync/token', { token })).status).toBe(423)
    expect((await request('GET', '/me', withProof('not-the-proof'))).status).toBe(423)

    const me = await request('GET', '/me', withProof(unlockProof))
    expect(me.status).toBe(200)
    expect(((await me.json()) as { session: { hasPasscode: boolean } }).session.hasPasscode).toBe(true)
  })

  it('should unlock with the passcode, ending the proof before', async () => {
    const { request, token, unlockProof, withProof } = await signInWithPasscode('unlock@example.com')

    expect((await request('POST', '/auth/unlock', { token, body: { passcode: '000000' } })).status).toBe(400)
    const answer = await request('POST', '/auth/unlock', { token, body: { passcode: PASSCODE } })
    const { unlockProof: newProof } = (await answer.json()) as { unlockProof: string }

    expect((await request('GET', '/me', withProof(newProof))).status).toBe(200)
    expect((await request('GET', '/me', withProof(unlockProof))).status).toBe(423)
  })

  it('should limit passcode tries for each session', async () => {
    const { request, token } = await signInWithPasscode('guessing@example.com')

    const statuses = []
    for (let attempt = 0; attempt < 11; attempt++) {
      statuses.push((await request('POST', '/auth/unlock', { token, body: { passcode: '111111' } })).status)
    }

    expect(statuses.slice(0, 10).every((status) => status === 400)).toBe(true)
    expect(statuses[10]).toBe(429)
  })

  it('should not count the right passcode against the tries, as a shared computer unlocks often', async () => {
    const { request, token } = await signInWithPasscode('busy@example.com')

    const statuses = []
    for (let attempt = 0; attempt < 12; attempt++) {
      statuses.push((await request('POST', '/auth/unlock', { token, body: { passcode: PASSCODE } })).status)
    }

    expect(statuses.every((status) => status === 200)).toBe(true)
  })

  it('should end the unlock on Lock now, and after 15 minutes unused', async () => {
    const { request, token, unlockProof, withProof } = await signInWithPasscode('idle@example.com')

    expect((await request('POST', '/auth/lock', withProof(unlockProof))).status).toBe(204)
    expect((await request('GET', '/me', withProof(unlockProof))).status).toBe(423)

    const { unlockProof: newProof } = (await (
      await request('POST', '/auth/unlock', { token, body: { passcode: PASSCODE } })
    ).json()) as { unlockProof: string }
    await testDatabase.db
      .updateTable('app.session')
      .set({ unlock_proof_used_at: new Date(Date.now() - 16 * 60 * 1000) }) // 16 mins ago
      .where('unlock_proof_used_at', 'is not', null)
      .execute()
    expect((await request('GET', '/me', withProof(newProof))).status).toBe(423)
  })

  it('should let a locked session sign out, for a forgotten passcode', async () => {
    const { request, token } = await signInWithPasscode('forgot@example.com')

    expect((await request('POST', '/auth/sign-out', { token })).status).toBe(204)
    expect((await request('POST', '/auth/unlock', { token, body: { passcode: PASSCODE } })).status).toBe(401)
  })

  it('should take the passcode off', async () => {
    const { request, token, unlockProof, withProof } = await signInWithPasscode('unset@example.com')

    await request('PUT', '/me/session/passcode', { ...withProof(unlockProof), body: { passcode: null } })

    expect((await request('GET', '/me', { token })).status).toBe(200)
  })

  it('should refuse a passcode shorter than 6 digits', async () => {
    const { request, signIn } = createTestApp(testDatabase)
    const token = await signIn('short@example.com')

    expect((await request('PUT', '/me/session/passcode', { token, body: { passcode: '12345' } })).status).toBe(422)
    expect((await request('PUT', '/me/session/passcode', { token, body: { passcode: 'abcdef' } })).status).toBe(422)
  })

  it('should give each session its own database key, the same each time', async () => {
    const { request, signIn } = createTestApp(testDatabase)
    const first = await signIn('keys@example.com')
    const second = await signIn('keys@example.com')
    const keyOf = async (token: string) =>
      ((await (await request('GET', '/sync/token', { token })).json()) as { databaseKey: string }).databaseKey

    const key = await keyOf(first)

    expect(key).toMatch(/^[0-9a-f]{64}$/)
    expect(await keyOf(first)).toBe(key)
    expect(await keyOf(second)).not.toBe(key)
  })

  it('should close the typing socket of a locked session that sends no proof', async () => {
    const { app, token, unlockProof } = await signInWithPasscode('typing-locked@example.com')
    const server = serve({ fetch: app.fetch, port: 0, websocket: { server: new WebSocketServer({ noServer: true }) } })
    await new Promise((resolve) => server.once('listening', resolve))
    const { port } = server.address() as AddressInfo

    const connect = async (proof: string | null) => {
      const socket = new WebSocket(`ws://127.0.0.1:${port}/typing`)
      const answer = new Promise<string>((resolve) => {
        socket.addEventListener('message', (event) => {
          resolve(String(event.data))
        })
        socket.addEventListener('close', (event) => {
          resolve(`closed ${event.code}`)
        })
      })
      await new Promise((resolve) => {
        socket.addEventListener('open', resolve)
      })
      socket.send(JSON.stringify({ type: 'auth', token, unlockProof: proof }))
      const result = await answer
      socket.close()
      return result
    }

    try {
      expect(await connect(null)).toBe('closed 4001')
      expect(await connect(unlockProof)).toBe(JSON.stringify({ type: 'ready' }))
    } finally {
      server.close()
    }
  })
})
