import { generateKeyPairSync } from 'node:crypto'

import { DevicePlatform } from '@jalwa/shared/devices'
import { afterEach, describe, expect, it, vi } from 'vitest'

import createFcmSender from '../../../../src/infra/push/createFcmSender.ts'

const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
const serviceAccount = JSON.stringify({
  project_id: 'jalwa',
  client_email: 'push@jalwa.example',
  private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
})

const notification = (token: string) => ({
  platform: DevicePlatform.android,
  token,
  title: 'Year 7',
  body: 'Bring a form',
  userId: crypto.randomUUID(),
  roomId: crypto.randomUUID(),
  messageId: crypto.randomUUID(),
  important: false,
  receipt: null,
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('createFcmSender', () => {
  it('should give up on a request that hangs, and forget only tokens Google says are gone', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const signals: (AbortSignal | null | undefined)[] = []
    const sentUserIds: string[] = []
    vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
      signals.push(init.signal)
      if (url.startsWith('https://oauth2.googleapis.com')) {
        return Promise.resolve(Response.json({ access_token: 'access', expires_in: 3600 }))
      }

      const { message } = JSON.parse(init.body as string) as { message: { token: string; data: { userId: string } } }
      sentUserIds.push(message.data.userId)
      if (message.token === 'gone') {
        return Promise.resolve(Response.json({ error: { status: 'UNREGISTERED' } }, { status: 404 }))
      }
      if (message.token === 'busy') {
        return Promise.resolve(Response.json({ error: { status: 'UNAVAILABLE' } }, { status: 503 }))
      }
      // What fetch does once AbortSignal.timeout fires
      return Promise.reject(new DOMException('The operation was aborted due to timeout', 'TimeoutError'))
    })

    const notifications = [notification('gone'), notification('busy'), notification('hangs')]
    const invalidTokens = await createFcmSender(serviceAccount)(notifications)

    expect(invalidTokens).toEqual(['gone'])
    expect(signals).toHaveLength(4)
    // Which account each push is for, so a phone with several opens the right one
    expect(sentUserIds).toEqual(notifications.map(({ userId }) => userId))
    expect(signals.every((signal) => signal instanceof AbortSignal)).toBe(true)
  })
})
