import { describe, expect, it } from 'vitest'

import createTestApp from '../harness/createTestApp.ts'
import setupTestDatabase from '../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

const device = {
  platform: 'ios',
  appVersion: '1.2.0',
  timeZone: 'Europe/London',
  notificationsAllowed: true,
  pushToken: 'a'.repeat(64),
}

describe('devices over HTTP', () => {
  it('should register a device, move its token on reinstall, and refuse a device id someone else has', async () => {
    const { request, signIn } = createTestApp(testDatabase)
    const janeToken = await signIn('devices-jane@example.com')
    const samToken = await signIn('devices-sam@example.com')
    const firstId = crypto.randomUUID()
    const secondId = crypto.randomUUID()

    const first = await request('PUT', `/devices/${firstId}`, { token: janeToken, body: device })
    const reinstalled = await request('PUT', `/devices/${secondId}`, { token: janeToken, body: device })
    const taken = await request('PUT', `/devices/${firstId}`, { token: samToken, body: device })
    const badZone = await request('PUT', `/devices/${crypto.randomUUID()}`, {
      token: janeToken,
      body: { ...device, timeZone: 'Mars/Olympus' },
    })

    expect([first.status, reinstalled.status, taken.status, badZone.status]).toEqual([204, 204, 409, 422])
    const rows = await testDatabase.db
      .selectFrom('app.device')
      .select(['id', 'push_token'])
      .where('id', 'in', [firstId, secondId])
      .orderBy('created_at')
      .execute()
    expect(rows).toEqual([
      { id: firstId, push_token: null },
      { id: secondId, push_token: device.pushToken },
    ])
  })
})
