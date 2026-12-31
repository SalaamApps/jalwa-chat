import makeKeyedId from '@jalwa/shared/ids/makeKeyedId'
import can from '@jalwa/shared/permissions/can'
import canReadPeriod from '@jalwa/shared/permissions/canReadPeriod'
import { afterAll, describe, expect, it } from 'vitest'

import createDatabase from '../../src/database/createDatabase.ts'
import loadActor from '../../src/permissions/loadActor.ts'
import { api, download, downloadUntil, signIn, unique, upload, waitForRow, waitForRowGone } from './stack.ts'

const db = createDatabase(process.env.STACK_DATABASE_URL ?? 'postgres://postgres:postgres@localhost:5432/jalwa')

afterAll(async () => {
  await db.destroy()
})

type Person = Awaited<ReturnType<typeof signIn>>

const userRoomId = async (userId: string, roomId: string) =>
  (
    await db
      .selectFrom('sync.user_room')
      .select('id')
      .where('user_id', '=', userId)
      .where('room_id', '=', roomId)
      .executeTakeFirstOrThrow()
  ).id

const setUpWorkspace = async () => {
  const owner = await signIn('owner')
  const { organisation, workspace } = await api<{ organisation: { id: string }; workspace: { id: string } }>(
    'POST',
    '/organisations',
    owner.token,
    { name: 'School', handle: unique('school'), workspace: { name: 'Main', timeZone: 'UTC' } },
  )
  const join = async (name: string, role = 'member'): Promise<Person> => {
    const person = await signIn(name)
    await api('POST', `/workspaces/${workspace.id}/invites`, owner.token, { email: person.email, role })
    const { invites } = await api<{ invites: { id: string }[] }>('GET', '/me/invites', person.token)
    await api('POST', `/invites/${invites[0]?.id ?? ''}/accept`, person.token)
    return person
  }
  const createRoom = async (name: string, memberUserIds: string[]) =>
    (
      await api<{ room: { id: string } }>('POST', `/workspaces/${workspace.id}/rooms`, owner.token, {
        name,
        memberUserIds,
      })
    ).room.id
  const post = async (person: Person, roomId: string, content: string) =>
    (
      await api<{ message: { id: string } }>('POST', `/rooms/${roomId}/messages`, person.token, {
        id: crypto.randomUUID(),
        content,
        clientCreatedAt: new Date().toISOString(),
      })
    ).message.id
  return { owner, organisation, workspace, join, createRoom, post }
}

describe('the streams against PowerSync', () => {
  it('should send each person exactly the messages can() says they read', async () => {
    const { owner, join, createRoom, post } = await setUpWorkspace()
    const [jane, sam, olly, ada] = await Promise.all([join('jane'), join('sam'), join('olly'), join('ada', 'admin')])
    const roomA = await createRoom('A', [jane.userId])
    const roomB = await createRoom('B', [sam.userId])
    const before = await post(owner, roomA, 'Before Olly')
    await api('POST', `/rooms/${roomA}/members`, owner.token, { userIds: [olly.userId], history: 'from_joining' })
    const after = await post(owner, roomA, 'After Olly')
    const inB = await post(sam, roomB, 'In B')
    await waitForRow(owner.token, 'message', inB)

    const messages = await db
      .selectFrom('sync.message')
      .innerJoin('app.room', 'app.room.id', 'sync.message.room_id')
      .select([
        'sync.message.id',
        'sync.message.room_id',
        'sync.message.room_period_id',
        'app.room.organisation_id',
        'app.room.workspace_id',
      ])
      .where('sync.message.id', 'in', [before, after, inB])
      .execute()

    for (const person of [owner, jane, sam, olly, ada]) {
      const actor = await loadActor(db, person.userId)
      const readableIds = new Set(
        messages
          .filter((message) => {
            const target = {
              type: 'room' as const,
              organisationId: message.organisation_id,
              workspaceId: message.workspace_id,
              roomId: message.room_id,
            }
            return can(actor, 'room.read', target) && canReadPeriod(actor, message.room_id, message.room_period_id)
          })
          .map((message) => message.id),
      )
      const device = await downloadUntil(person.token, ($device) =>
        [...readableIds].every((id) => $device.has('message', id)),
      )
      for (const message of messages) {
        expect({ person: person.email, message: message.id, sent: device.has('message', message.id) }).toEqual({
          person: person.email,
          message: message.id,
          sent: readableIds.has(message.id),
        })
      }
    }
  })

  it('should send a private reply to a task only to its readers', async () => {
    const { owner, join, createRoom, post } = await setUpWorkspace()
    const [jane, sam] = await Promise.all([join('jane'), join('sam')])
    const roomId = await createRoom('Year 7', [jane.userId, sam.userId])
    const task = await post(owner, roomId, 'Bring a form')
    const todoId = crypto.randomUUID()
    await upload(owner.token, [{ op: 'PUT', type: 'todo', id: todoId, data: { message_id: task } }])
    const janeReply = crypto.randomUUID()
    const now = new Date().toISOString()
    await upload(
      jane.token,
      [
        {
          op: 'PUT',
          type: 'message',
          id: janeReply,
          data: {
            room_id: roomId,
            content: 'Done',
            thread_id: task,
            thread_user_id: jane.userId,
            client_created_at: now,
          },
        },
      ],
      [
        {
          op: 'PUT',
          type: 'todo_response',
          id: makeKeyedId('todo_response', todoId, jane.userId),
          data: { todo_id: todoId, thread_user_id: jane.userId, submitted_at: now },
        },
      ],
    )

    await waitForRow(owner.token, 'message', janeReply)
    const [ownerDevice, janeDevice, samDevice] = await Promise.all([
      download(owner.token),
      download(jane.token),
      download(sam.token),
    ])

    expect(ownerDevice.has('message', janeReply)).toBe(true)
    expect(janeDevice.has('message', janeReply)).toBe(true)
    expect(samDevice.has('message', janeReply)).toBe(false)
    expect(samDevice.rows.get('todo_response')).toBeUndefined()
  })

  it('should send a main account the membership of each linked account while it looks after it, and nobody else', async () => {
    const { owner, workspace, join } = await setUpWorkspace()
    const [parent, child, sam] = await Promise.all([join('parent'), join('child'), join('sam')])
    await api('POST', `/workspaces/${workspace.id}/links`, owner.token, {
      linkedUserId: child.userId,
      mainUserId: parent.userId,
    })
    const childMembership = await db
      .selectFrom('sync.workspace_member')
      .select('id')
      .where('user_id', '=', child.userId)
      .executeTakeFirstOrThrow()

    await waitForRow(parent.token, 'workspace_member', childMembership.id)
    const samDevice = await download(sam.token)

    expect(samDevice.has('workspace_member', childMembership.id)).toBe(false)

    await api('DELETE', `/workspaces/${workspace.id}/links/${child.userId}`, owner.token)
    await waitForRowGone(parent.token, 'workspace_member', childMembership.id)
  })

  it("should send a workspace's admins to everyone in it and nobody else, so anyone can mention one in support", async () => {
    const { owner, workspace, join } = await setUpWorkspace()
    const jane = await join('jane')
    const outsider = await signIn('outsider')
    const ownerAdmin = await db
      .selectFrom('sync.admin_workspace')
      .select('id')
      .where('workspace_id', '=', workspace.id)
      .where('user_id', '=', owner.userId)
      .executeTakeFirstOrThrow()

    await waitForRow(jane.token, 'workspace_admin', ownerAdmin.id)
    const outsiderDevice = await download(outsider.token)

    expect(outsiderDevice.has('workspace_admin', ownerAdmin.id)).toBe(false)
  })

  it('should give a member one more bucket for each room they join', async () => {
    const { owner, join, createRoom } = await setUpWorkspace()
    const jane = await join('jane')
    const one = await createRoom('One', [jane.userId])
    await waitForRow(jane.token, 'user_room', await userRoomId(jane.userId, one))
    const withOne = await download(jane.token)
    await createRoom('Two', [jane.userId])
    const three = await createRoom('Three', [jane.userId])
    await waitForRow(jane.token, 'user_room', await userRoomId(jane.userId, three))
    const withThree = await download(jane.token)
    const ownerDevice = await download(owner.token)

    expect(withThree.buckets - withOne.buckets).toBe(2)
    // Someone who runs the workspace reads every room through one bucket, however many rooms there are
    expect(ownerDevice.buckets).toBeLessThan(withThree.buckets + 5)
    console.log(`[BUCKETS] member of 3 rooms: ${String(withThree.buckets)}, owner: ${String(ownerDevice.buckets)}`)
  })

  it('should send the members of a room that hides them only to its admins, and each member their own', async () => {
    const { owner, workspace, join, post } = await setUpWorkspace()
    const [jane, sam, ada] = await Promise.all([join('jane'), join('sam'), join('ada')])
    const roomId = (
      await api<{ room: { id: string } }>('POST', `/workspaces/${workspace.id}/rooms`, owner.token, {
        name: 'News',
        postPermission: 'admins',
        memberUserIds: [jane.userId, sam.userId, ada.userId],
      })
    ).room.id
    await api('PUT', `/rooms/${roomId}/admins/${ada.userId}`, owner.token)
    const notice = await post(owner, roomId, 'Trip on Friday')
    const react = (person: Person) =>
      upload(person.token, [
        {
          op: 'PUT',
          type: 'message_reaction',
          id: makeKeyedId('message_reaction', notice, person.userId),
          data: {
            message_id: notice,
            room_id: roomId,
            workspace_id: workspace.id,
            user_id: person.userId,
            emoji: '👍',
            reacted_at: new Date().toISOString(),
          },
        },
      ])
    await Promise.all([react(jane), react(sam)])
    const samJoined = (
      await db
        .selectFrom('sync.room_event')
        .select('id')
        .where('room_id', '=', roomId)
        .where('user_id', '=', sam.userId)
        .executeTakeFirstOrThrow()
    ).id
    await waitForRow(jane.token, 'room_event', samJoined)

    await api('PATCH', `/rooms/${roomId}`, owner.token, { membersHidden: true })
    const memberRowId = async (userId: string) =>
      (
        await db
          .selectFrom('sync.room_member')
          .select('id')
          .where('room_id', '=', roomId)
          .where('user_id', '=', userId)
          .executeTakeFirstOrThrow()
      ).id
    const [janeRow, samRow, ownerRow] = await Promise.all([
      memberRowId(jane.userId),
      memberRowId(sam.userId),
      memberRowId(owner.userId),
    ])

    await waitForRowGone(jane.token, 'room_member', samRow)
    await waitForRow(ada.token, 'room_member', samRow)
    const janeDevice = await download(jane.token)

    expect(janeDevice.has('room_member', janeRow)).toBe(true)
    expect(janeDevice.has('room_member', ownerRow)).toBe(true)
    // Nor anything else that names the others, though the earlier join lines and reactions were on her device
    expect(janeDevice.has('room_event', samJoined)).toBe(false)
    expect(janeDevice.has('message_reaction', makeKeyedId('message_reaction', notice, sam.userId))).toBe(false)
    expect(janeDevice.has('message_reaction', makeKeyedId('message_reaction', notice, jane.userId))).toBe(true)
    const adaDevice = await download(ada.token)
    expect(adaDevice.has('room_event', samJoined)).toBe(true)
    expect(adaDevice.has('message_reaction', makeKeyedId('message_reaction', notice, sam.userId))).toBe(true)

    await api('PATCH', `/rooms/${roomId}`, owner.token, { postPermission: 'everyone' })
    await waitForRow(jane.token, 'room_member', samRow)
  })

  it("should send a room's receipts to its readers and to admins whose devices do not hold every room", async () => {
    const { owner, workspace, join, createRoom, post } = await setUpWorkspace()
    const [jane, sam, ada] = await Promise.all([join('jane'), join('sam'), join('ada', 'admin')])
    await api('PUT', `/workspaces/${workspace.id}/admin-devices`, owner.token, { holdAll: false })
    const roomId = await createRoom('Year 7', [jane.userId])
    const news = (
      await api<{ room: { id: string } }>('POST', `/workspaces/${workspace.id}/rooms`, owner.token, {
        name: 'News',
        postPermission: 'admins',
        memberUserIds: [jane.userId, ada.userId],
      })
    ).room.id
    await post(owner, roomId, 'Hello')
    await post(owner, news, 'Term starts Monday')
    await api('PUT', `/rooms/${roomId}/read-cursor`, jane.token, { readSeq: 1 })
    await api('PUT', `/rooms/${news}/read-cursor`, jane.token, { readSeq: 1 })

    // The receipts job runs a few seconds after a cursor moves, so each waits for some to arrive
    const receiptsOf = async (person: Person, room: string) =>
      (
        await downloadUntil(person.token, (device) => (device.rows.get('room_receipt')?.size ?? 0) > 0, {
          subscriptions: [{ stream: 'room_receipts', parameters: { room_id: room } }],
        })
      ).rows.get('room_receipt') ?? new Set<string>()
    const janeReceipts = await receiptsOf(jane, roomId)
    const adaReader = await db
      .selectFrom('sync.room_reader')
      .select('sees_receipts')
      .where('room_id', '=', news)
      .where('user_id', '=', ada.userId)
      .executeTakeFirstOrThrow()

    expect(janeReceipts.size).toBeGreaterThan(0)
    const samDevice = await download(sam.token, {
      subscriptions: [{ stream: 'room_receipts', parameters: { room_id: roomId } }],
    })
    expect(samDevice.rows.get('room_receipt')?.size ?? 0).toBe(0)
    // Ada's workspace role counts in the broadcast she joined as a member, and running the workspace reaches the room
    // she isn't in
    expect(adaReader.sees_receipts).toBe(true)
    expect((await receiptsOf(ada, news)).size).toBeGreaterThan(0)
    expect((await receiptsOf(ada, roomId)).size).toBeGreaterThan(0)
  })
})
