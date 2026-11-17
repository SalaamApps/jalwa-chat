import { describe, expect, it } from 'vitest'

import createTestApp from '../harness/createTestApp.ts'
import setupTestDatabase from '../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

describe('polls and pins over HTTP', () => {
  it('should run a poll from asking to closing, and pin it', async () => {
    const { request, signIn } = createTestApp(testDatabase)
    const token = await signIn('polls@example.com')
    const created = (await (
      await request('POST', '/organisations', {
        token,
        body: { name: 'School', handle: 'polls-school', workspace: { name: 'Main', timeZone: 'UTC' } },
      })
    ).json()) as { workspace: { id: string } }
    const room = (
      (await (
        await request('POST', `/workspaces/${created.workspace.id}/rooms`, { token, body: { name: 'Staff' } })
      ).json()) as { room: { id: string } }
    ).room
    const { message } = (await (
      await request('POST', `/rooms/${room.id}/messages`, { token, body: { content: 'Trip day?' } })
    ).json()) as { message: { id: string } }

    const pollResponse = await request('POST', `/messages/${message.id}/poll`, {
      token,
      body: {
        question: 'Which day?',
        options: [
          { id: 'mon', text: 'Monday' },
          { id: 'fri', text: 'Friday' },
        ],
      },
    })
    expect(pollResponse.status).toBe(201)
    const { poll } = (await pollResponse.json()) as { poll: { id: string } }

    expect((await request('PUT', `/polls/${poll.id}/vote`, { token, body: { optionIds: ['fri'] } })).status).toBe(204)
    expect((await request('POST', `/polls/${poll.id}/close`, { token })).status).toBe(200)

    const lateVote = await request('PUT', `/polls/${poll.id}/vote`, { token, body: { optionIds: ['mon'] } })
    expect(lateVote.status).toBe(409)
    expect(await lateVote.json()).toMatchObject({ error: { code: 'poll_closed' } })

    expect((await request('PUT', `/messages/${message.id}/pin`, { token })).status).toBe(204)
    expect((await request('DELETE', `/messages/${message.id}/pin`, { token })).status).toBe(204)
  })
})
