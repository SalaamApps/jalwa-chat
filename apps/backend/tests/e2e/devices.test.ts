import { describe, expect, it } from 'vitest'

import createTestApp from '../harness/createTestApp.ts'
import setupTestDatabase from '../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

const device = {
  installId: crypto.randomUUID(),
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
    // A reinstall signs in again, which is a new session
    const janeAgainToken = await signIn('devices-jane@example.com')
    const firstId = crypto.randomUUID()
    const secondId = crypto.randomUUID()

    const first = await request('PUT', `/devices/${firstId}`, { token: janeToken, body: device })
    const reinstalled = await request('PUT', `/devices/${secondId}`, {
      token: janeAgainToken,
      body: { ...device, installId: crypto.randomUUID() },
    })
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

  it('should share a token between the accounts of one install, and take it from them for another install', async () => {
    const { request, signIn } = createTestApp(testDatabase)
    const parentToken = await signIn('devices-parent@example.com')
    const childToken = await signIn('devices-child@example.com')
    const nextToken = await signIn('devices-next@example.com')
    const parentId = crypto.randomUUID()
    const childId = crypto.randomUUID()
    const nextId = crypto.randomUUID()
    const pushToken = 'd'.repeat(64)
    const readIds = async () =>
      (await testDatabase.db.selectFrom('app.device').select('id').where('push_token', '=', pushToken).execute())
        .map((row) => row.id)
        .toSorted()

    await request('PUT', `/devices/${parentId}`, { token: parentToken, body: { ...device, pushToken } })
    await request('PUT', `/devices/${childId}`, { token: childToken, body: { ...device, pushToken } })
    expect(await readIds()).toEqual([parentId, childId].toSorted())

    // The parent signs in again on the same install, which leaves their old row without the token
    const parentAgainId = crypto.randomUUID()
    const parentAgainToken = await signIn('devices-parent@example.com')
    await request('PUT', `/devices/${parentAgainId}`, { token: parentAgainToken, body: { ...device, pushToken } })
    expect(await readIds()).toEqual([parentAgainId, childId].toSorted())

    // Reinstalled without signing out, so the phone kept its token, and someone else signed in
    await request('PUT', `/devices/${nextId}`, {
      token: nextToken,
      body: { ...device, installId: crypto.randomUUID(), pushToken },
    })
    expect(await readIds()).toEqual([nextId])
  })

  it('should keep one device per session, replacing it when the app sends a new id', async () => {
    const { request, signIn } = createTestApp(testDatabase)
    const token = await signIn('devices-one@example.com')
    const firstId = crypto.randomUUID()
    const secondId = crypto.randomUUID()

    await request('PUT', `/devices/${firstId}`, { token, body: { ...device, pushToken: 'b'.repeat(64) } })
    await request('PUT', `/devices/${secondId}`, { token, body: { ...device, pushToken: 'c'.repeat(64) } })

    const rows = await testDatabase.db
      .selectFrom('app.device')
      .select('id')
      .where('id', 'in', [firstId, secondId])
      .execute()
    expect(rows).toEqual([{ id: secondId }])
  })

  it('should keep the newest problems a phone reports, from that phone only', async () => {
    const { request, signIn } = createTestApp(testDatabase)
    const janeToken = await signIn('problems-jane@example.com')
    const otherSessionToken = await signIn('problems-jane@example.com')
    const deviceId = crypto.randomUUID()
    await request('PUT', `/devices/${deviceId}`, {
      token: janeToken,
      body: { ...device, installId: crypto.randomUUID() },
    })
    const problemAt = (minutesAgo: number) => ({
      kind: 'sync',
      message: `Sync failed ${minutesAgo} ${'x'.repeat(400)}`,
      occurredAt: new Date(Date.now() - minutesAgo * 60_000).toISOString(),
    })

    const first = await request('POST', `/devices/${deviceId}/problems`, {
      token: janeToken,
      body: { appVersion: '1.2.0', problems: Array.from({ length: 20 }, (_, index) => problemAt(index + 10)) },
    })
    const newer = await request('POST', `/devices/${deviceId}/problems`, {
      token: janeToken,
      body: {
        appVersion: '1.2.1',
        problems: [{ kind: 'crash', message: 'TypeError: boom', occurredAt: new Date().toISOString() }],
      },
    })
    const fromElsewhere = await request('POST', `/devices/${deviceId}/problems`, {
      token: otherSessionToken,
      body: { appVersion: '1.2.0', problems: [problemAt(1)] },
    })
    const tooMany = await request('POST', `/devices/${deviceId}/problems`, {
      token: janeToken,
      body: { appVersion: '1.2.0', problems: Array.from({ length: 21 }, () => problemAt(1)) },
    })

    expect([first.status, newer.status, fromElsewhere.status, tooMany.status]).toEqual([204, 204, 404, 422])
    const rows = await testDatabase.db
      .selectFrom('app.device_problem')
      .select(['kind', 'message', 'app_version'])
      .where('device_id', '=', deviceId)
      .orderBy('occurred_at', 'desc')
      .execute()
    expect(rows).toHaveLength(20)
    expect(rows[0]).toEqual({ kind: 'crash', message: 'TypeError: boom', app_version: '1.2.1' })
    // The oldest went, and long messages were cut
    expect(rows.at(-1)?.message.startsWith('Sync failed 28 ')).toBe(true)
    expect(rows[1]?.message).toHaveLength(300)
  })
})
