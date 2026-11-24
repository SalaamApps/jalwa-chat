import makeKeyedId from '@jalwa/shared/ids/makeKeyedId'
import { describe, expect, it } from 'vitest'

import addTestMemberOverHttp from '../harness/factories/addTestMemberOverHttp.ts'
import createTestApp from '../harness/createTestApp.ts'
import setupTestDatabase from '../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

const setUp = async () => {
  const { request, signIn } = createTestApp(testDatabase)
  const ownerToken = await signIn(`owner-${crypto.randomUUID()}@example.com`)
  const created = (await (
    await request('POST', '/organisations', {
      token: ownerToken,
      body: {
        name: 'School',
        handle: `t-${crypto.randomUUID().slice(0, 8)}`,
        workspace: { name: 'Main', timeZone: 'UTC' },
      },
    })
  ).json()) as { organisation: { id: string }; workspace: { id: string } }
  const sam = await addTestMemberOverHttp({
    signIn,
    testDatabase,
    organisationId: created.organisation.id,
    workspaceId: created.workspace.id,
  })
  const room = (
    (await (
      await request('POST', `/workspaces/${created.workspace.id}/rooms`, {
        token: ownerToken,
        body: { name: 'Year 7', memberUserIds: [sam.userId] },
      })
    ).json()) as { room: { id: string } }
  ).room

  let opId = 0
  const upload = async (token: string, crud: { type: string; id: string; data: Record<string, unknown> }[]) => {
    opId += 1
    const response = await request('POST', '/sync/upload', {
      token,
      body: {
        schema_version: 1,
        client_id: 'phone-1',
        crud: crud.map((entry, index) => ({ op_id: opId * 10 + index, op: 'PUT', tx_id: opId, ...entry })),
      },
    })
    return (await response.json()) as { applied: number; rejected: number; parked: number }
  }
  const message = (data: Record<string, unknown>) => ({
    type: 'message',
    id: crypto.randomUUID(),
    data: { room_id: room.id, client_created_at: new Date().toISOString(), ...data },
  })

  return { ownerToken, sam, room, upload, message }
}

describe('handing in a task over sync upload', () => {
  it('should hand in only when the person hands it in, after sending their work, never on a reply', async () => {
    const { ownerToken, sam, upload, message } = await setUp()
    const taskMessage = message({ content: 'Hand in your volcano diagram' })
    const todoId = crypto.randomUUID()
    await upload(ownerToken, [
      taskMessage,
      { type: 'todo', id: todoId, data: { message_id: taskMessage.id, needs_hand_in: true } },
    ])
    const responseId = makeKeyedId('todo_response', todoId, sam.userId)
    const handIn = { type: 'todo_response', id: responseId, data: { todo_id: todoId, thread_user_id: sam.userId } }
    const handInNow = () => ({ ...handIn, data: { ...handIn.data, submitted_at: new Date().toISOString() } })
    const readResponse = () =>
      testDatabase.db.selectFrom('sync.todo_response').select('id').where('id', '=', responseId).executeTakeFirst()

    expect(await upload(sam.token, [handInNow()])).toEqual({ applied: 0, rejected: 1, parked: 0 })
    const rejection = await testDatabase.db
      .selectFrom('sync.write_rejection')
      .select('reason_code')
      .where('row_id', '=', responseId)
      .executeTakeFirstOrThrow()
    expect(rejection.reason_code).toBe('not_handed_in')

    await upload(sam.token, [
      message({ content: 'Here is my diagram', thread_id: taskMessage.id, thread_user_id: sam.userId }),
    ])
    expect(await readResponse()).toBeUndefined()

    expect(await upload(sam.token, [handInNow()])).toEqual({ applied: 1, rejected: 0, parked: 0 })
    expect(await readResponse()).toEqual({ id: responseId })
  })
})
