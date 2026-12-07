import { describe, expect, it } from 'vitest'

import createTestApp from '../harness/createTestApp.ts'
import addTestMemberOverHttp from '../harness/factories/addTestMemberOverHttp.ts'
import setupTestDatabase from '../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

describe('personal settings over HTTP', () => {
  it('should set preferences, save a message, read a room and hide a member', async () => {
    const { request, signIn } = createTestApp(testDatabase)
    const ownerToken = await signIn('prefs-owner@example.com')
    const created = (await (
      await request('POST', '/organisations', {
        token: ownerToken,
        body: { name: 'School', handle: 'prefs-school', workspace: { name: 'Main', timeZone: 'UTC' } },
      })
    ).json()) as { organisation: { id: string }; workspace: { id: string } }
    const add = () =>
      addTestMemberOverHttp({
        signIn,
        testDatabase,
        organisationId: created.organisation.id,
        workspaceId: created.workspace.id,
      })
    const jane = await add()
    const sam = await add()
    const room = (
      (await (
        await request('POST', `/workspaces/${created.workspace.id}/rooms`, {
          token: ownerToken,
          body: { name: 'Staff', memberUserIds: [jane.userId, sam.userId] },
        })
      ).json()) as { room: { id: string } }
    ).room
    const { message } = (await (
      await request('POST', `/rooms/${room.id}/messages`, { token: ownerToken, body: { content: 'Remember the trip' } })
    ).json()) as { message: { id: string; seq: number } }

    const results = [
      await request('PUT', '/me/preference', {
        token: jane.token,
        body: { quickReactions: ['👍', '🎉'], quietHoursStart: '22:00', quietHoursEnd: '07:00' },
      }),
      await request('PUT', `/rooms/${room.id}/preference`, {
        token: jane.token,
        body: { pinned: true, notificationLevel: 'mentions' },
      }),
      await request('PUT', `/messages/${message.id}/saved`, {
        token: jane.token,
        body: { remindAt: new Date(Date.now() + 3_600_000).toISOString() },
      }),
      await request('PUT', `/rooms/${room.id}/read-cursor`, { token: jane.token, body: { readSeq: message.seq } }),
      await request('PUT', `/people/${sam.userId}/hidden`, { token: jane.token }),
    ]
    expect(results.map((response) => response.status)).toEqual([204, 204, 204, 204, 204])

    // A notification's Mark as done and Snooze send only what they change
    const savedOf = () =>
      testDatabase.db
        .selectFrom('sync.saved_message')
        .select(['remind_at', 'completed_at'])
        .where('message_id', '=', message.id)
        .executeTakeFirstOrThrow()
    const { remind_at: remindAt } = await savedOf()
    const done = await request('PUT', `/messages/${message.id}/saved`, {
      token: jane.token,
      body: { completedAt: new Date().toISOString() },
    })
    expect(done.status).toBe(204)
    expect(await savedOf()).toMatchObject({ remind_at: remindAt, completed_at: expect.any(Date) as Date })
    const snoozedTo = new Date(Date.now() + 5 * 60 * 1000)
    await request('PUT', `/messages/${message.id}/saved`, { token: jane.token, body: { remindAt: snoozedTo } })
    expect(await savedOf()).toEqual({ remind_at: snoozedTo, completed_at: null })

    const hideAdmin = await request(
      'PUT',
      `/people/${(await testDatabase.db.selectFrom('app.user').select('id').where('email', '=', 'prefs-owner@example.com').executeTakeFirstOrThrow()).id}/hidden`,
      { token: jane.token },
    )
    expect(hideAdmin.status).toBe(403)
    expect(await hideAdmin.json()).toMatchObject({ error: { code: 'cannot_hide_admin' } })
  })
})
