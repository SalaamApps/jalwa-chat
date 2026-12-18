import { RoomEventType } from '@jalwa/shared/messages'
import type { Actor } from '@jalwa/shared/permissions/Actor'
import { WorkspaceRole } from '@jalwa/shared/roles'
import { RoomPostPermission } from '@jalwa/shared/rooms'
import type { Transaction } from 'kysely'
import { describe, expect, it } from 'vitest'

import type { Database } from '../../../../src/database/types.ts'
import deleteMessage from '../../../../src/domains/messages/deleteMessage.ts'
import editMessage from '../../../../src/domains/messages/editMessage.ts'
import postMessage from '../../../../src/domains/messages/postMessage.ts'
import leaveRoom from '../../../../src/domains/rooms/leaveRoom.ts'
import removeRoomMember from '../../../../src/domains/rooms/removeRoomMember.ts'
import setBlockedWords from '../../../../src/domains/safety/setBlockedWords.ts'
import EditedElsewhereError from '../../../../src/errors/EditedElsewhereError.ts'
import ForbiddenError from '../../../../src/errors/ForbiddenError.ts'
import IdConflictError from '../../../../src/errors/IdConflictError.ts'
import MessageDeletedError from '../../../../src/errors/MessageDeletedError.ts'
import NotFoundError from '../../../../src/errors/NotFoundError.ts'
import ParentMissingError from '../../../../src/errors/ParentMissingError.ts'
import loadActor from '../../../../src/permissions/loadActor.ts'
import addTestWorkspaceMember from '../../../harness/factories/addTestWorkspaceMember.ts'
import createTestOrganisation from '../../../harness/factories/createTestOrganisation.ts'
import createTestRoom from '../../../harness/factories/createTestRoom.ts'
import postTestMessage from '../../../harness/factories/postTestMessage.ts'
import readRoomState from '../../../harness/readRoomState.ts'
import readAuditEvents from '../../../harness/readAuditEvents.ts'
import setupTestDatabase from '../../../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

const run = <T>(action: (trx: Transaction<Database>) => Promise<T>) => testDatabase.db.transaction().execute(action)

const setUp = async ({ postPermission = RoomPostPermission.everyone } = {}) => {
  const { organisation, workspace, ownerActor } = await createTestOrganisation(testDatabase.db)
  const addMember = (role = WorkspaceRole.member) =>
    addTestWorkspaceMember(testDatabase.db, { organisationId: organisation.id, workspaceId: workspace.id, role })
  const jane = await addMember()
  const sam = await addMember()
  const room = await createTestRoom(testDatabase.db, ownerActor, {
    workspaceId: workspace.id,
    memberUserIds: [jane.userId, sam.userId],
    postPermission,
  })
  const reload = (actor: Actor) => loadActor(testDatabase.db, actor.userId)
  return {
    organisation,
    workspace,
    ownerActor,
    room,
    addMember,
    jane: await reload(jane.actor),
    sam: await reload(sam.actor),
    reload,
  }
}

const readSeqs = async (roomId: string) => {
  const [messages, events] = await Promise.all([
    testDatabase.db.selectFrom('sync.message').select('seq').where('room_id', '=', roomId).execute(),
    testDatabase.db.selectFrom('sync.room_event').select('seq').where('room_id', '=', roomId).execute(),
  ])
  return [...messages, ...events].map((row) => row.seq).toSorted((a, b) => a - b)
}

describe('postMessage', () => {
  it('should give each message the next seq, shared with room events and without gaps', async () => {
    const { room, jane, sam } = await setUp()

    await postTestMessage(testDatabase.db, jane, { roomId: room.id })
    await postTestMessage(testDatabase.db, sam, { roomId: room.id })

    const seqs = await readSeqs(room.id)
    expect(seqs).toEqual(Array.from({ length: seqs.length }, (_, index) => index + 1))
  })

  it('should give messages posted at once distinct seqs', async () => {
    const { room, jane, sam } = await setUp()

    await Promise.all(
      Array.from({ length: 10 }, (_, index) =>
        postTestMessage(testDatabase.db, index % 2 ? jane : sam, { roomId: room.id }),
      ),
    )

    const seqs = await readSeqs(room.id)
    expect(new Set(seqs).size).toBe(seqs.length)
    expect(seqs.at(-1)).toBe(seqs.length)
  })

  it('should keep the device id and set the week, author and times', async () => {
    const { room, jane } = await setUp()
    const id = crypto.randomUUID()

    const message = await postTestMessage(testDatabase.db, jane, { roomId: room.id, id, content: 'Hi all' })

    expect(message).toMatchObject({
      id,
      author_user_id: jane.userId,
      content: 'Hi all',
      workspace_id: room.workspace_id,
    })
    expect(message.week).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })

  it('should post a message sent twice once, returning the same row', async () => {
    const { room, jane } = await setUp()
    const id = crypto.randomUUID()

    const first = await postTestMessage(testDatabase.db, jane, { roomId: room.id, id })
    const second = await postTestMessage(testDatabase.db, jane, { roomId: room.id, id })

    expect(second).toEqual(first)
    const count = await testDatabase.db.selectFrom('sync.message').select('id').where('id', '=', id).execute()
    expect(count).toHaveLength(1)
  })

  it('should refuse an id someone else already used', async () => {
    const { room, jane, sam } = await setUp()
    const id = crypto.randomUUID()
    await postTestMessage(testDatabase.db, jane, { roomId: room.id, id })

    await expect(postTestMessage(testDatabase.db, sam, { roomId: room.id, id })).rejects.toThrow(IdConflictError)
  })

  it('should count a device clock set in the future as the time the backend received it', async () => {
    const { room, jane } = await setUp()
    const before = Date.now()

    const message = await postTestMessage(testDatabase.db, jane, {
      roomId: room.id,
      clientCreatedAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
    })

    expect(message.client_created_at.getTime()).toBeLessThanOrEqual(Date.now())
    expect(message.client_created_at.getTime()).toBeGreaterThanOrEqual(before)
  })

  it('should keep the time a message was written offline', async () => {
    const { room, jane } = await setUp()
    const writtenAt = new Date(Date.now() - 60 * 60 * 1000)

    const message = await postTestMessage(testDatabase.db, jane, { roomId: room.id, clientCreatedAt: writtenAt })

    expect(message.client_created_at).toEqual(writtenAt)
  })

  it('should refuse someone who is not in the room', async () => {
    const { room, addMember } = await setUp()
    const outsider = await addMember()

    await expect(postTestMessage(testDatabase.db, outsider.actor, { roomId: room.id })).rejects.toThrow(ForbiddenError)
  })

  it('should let only admins post in a broadcast room', async () => {
    const { room, jane, ownerActor } = await setUp({ postPermission: RoomPostPermission.admins })

    await expect(postTestMessage(testDatabase.db, jane, { roomId: room.id })).rejects.toThrow(ForbiddenError)
    await expect(postTestMessage(testDatabase.db, ownerActor, { roomId: room.id })).resolves.toBeDefined()
  })

  it('should add a workspace admin who posts without joining, with no joined line', async () => {
    const { room, addMember } = await setUp()
    const admin = await addMember(WorkspaceRole.admin)
    const eventsBefore = await testDatabase.db
      .selectFrom('sync.room_event')
      .select('id')
      .where('room_id', '=', room.id)
      .execute()

    await postTestMessage(testDatabase.db, admin.actor, { roomId: room.id })

    expect((await readRoomState(testDatabase.db, room.id)).activeMemberIds).toContain(admin.userId)
    const eventsAfter = await testDatabase.db
      .selectFrom('sync.room_event')
      .select('id')
      .where('room_id', '=', room.id)
      .execute()
    expect(eventsAfter).toHaveLength(eventsBefore.length)
  })

  it('should refuse a reply to a message that is not in the room', async () => {
    const { room, jane, ownerActor, workspace } = await setUp()
    const otherRoom = await createTestRoom(testDatabase.db, ownerActor, { workspaceId: workspace.id, name: 'Other' })
    const elsewhere = await postTestMessage(testDatabase.db, ownerActor, { roomId: otherRoom.id })

    await expect(
      postTestMessage(testDatabase.db, jane, { roomId: room.id, replyToMessageId: elsewhere.id }),
    ).rejects.toThrow(ParentMissingError)
    await expect(
      postTestMessage(testDatabase.db, jane, { roomId: room.id, replyToMessageId: crypto.randomUUID() }),
    ).rejects.toThrow(ParentMissingError)
  })

  it('should put a thread reply under a root message, and refuse one under a reply', async () => {
    const { room, jane, sam } = await setUp()
    const root = await postTestMessage(testDatabase.db, jane, { roomId: room.id })

    const reply = await postTestMessage(testDatabase.db, sam, { roomId: room.id, threadId: root.id })
    expect(reply.thread_id).toBe(root.id)

    await expect(postTestMessage(testDatabase.db, jane, { roomId: room.id, threadId: reply.id })).rejects.toThrow(
      ParentMissingError,
    )
  })

  it('should post a message once when the same post arrives twice at the same moment', async () => {
    const { room, jane } = await setUp()
    const id = crypto.randomUUID()

    const results = await Promise.all(
      Array.from({ length: 3 }, () => postTestMessage(testDatabase.db, jane, { roomId: room.id, id })),
    )

    expect(new Set(results.map((message) => message.seq)).size).toBe(1)
  })

  it('should refuse a post that waited for the room while its author was taken out', async () => {
    for (let attempt = 0; attempt < 5; attempt++) {
      const { room, jane, ownerActor } = await setUp()

      await Promise.allSettled([
        postTestMessage(testDatabase.db, jane, { roomId: room.id }),
        run((trx) => removeRoomMember(trx, ownerActor, { roomId: room.id, userId: jane.userId })),
      ])

      const posted = await testDatabase.db
        .selectFrom('sync.message')
        .select('seq')
        .where('room_id', '=', room.id)
        .where('author_user_id', '=', jane.userId)
        .executeTakeFirst()
      const left = await testDatabase.db
        .selectFrom('sync.room_event')
        .select('seq')
        .where('room_id', '=', room.id)
        .where('user_id', '=', jane.userId)
        .where('type', '=', RoomEventType.memberLeft)
        .executeTakeFirst()
      if (posted && left) expect(posted.seq).toBeLessThan(left.seq)
    }
  })

  it('should refuse a post over HTTP in a read-only organisation, and accept an upload within the grace', async () => {
    const { room, jane, organisation, reload } = await setUp()
    await testDatabase.db
      .updateTable('app.organisation')
      .set({ read_only_at: new Date(Date.now() - 60_000) })
      .where('id', '=', organisation.id)
      .execute()
    const readOnlyJane = await reload(jane)
    const post = (via: 'http' | 'upload') =>
      run((trx) =>
        postMessage(
          trx,
          readOnlyJane,
          { id: crypto.randomUUID(), roomId: room.id, content: 'Written offline', clientCreatedAt: new Date() },
          { via },
        ),
      )

    await expect(post('http')).rejects.toThrow(ForbiddenError)
    await expect(post('upload')).resolves.toBeDefined()
  })

  it('should write nothing when posting is refused', async () => {
    const { room, addMember } = await setUp()
    const outsider = await addMember()
    const lastSeqBefore = (
      await testDatabase.db
        .selectFrom('app.room')
        .select('last_seq')
        .where('id', '=', room.id)
        .executeTakeFirstOrThrow()
    ).last_seq

    await run((trx) =>
      postMessage(trx, outsider.actor, {
        id: crypto.randomUUID(),
        roomId: room.id,
        content: 'x',
        clientCreatedAt: new Date(),
      }),
    ).catch(() => undefined)

    const lastSeqAfter = (
      await testDatabase.db
        .selectFrom('app.room')
        .select('last_seq')
        .where('id', '=', room.id)
        .executeTakeFirstOrThrow()
    ).last_seq
    expect(lastSeqAfter).toBe(lastSeqBefore)
  })
})

describe('editMessage', () => {
  it('should change the text, keep the old text in the archive and mark it edited', async () => {
    const { room, jane } = await setUp()
    const message = await postTestMessage(testDatabase.db, jane, { roomId: room.id, content: 'Helo' })
    const editedAt = new Date()

    const edited = await run((trx) =>
      editMessage(trx, jane, { messageId: message.id, content: 'Hello', editedAt, editBaseAt: null }),
    )

    expect(edited).toMatchObject({ content: 'Hello', edited_at: editedAt })
    const revisions = await testDatabase.db
      .selectFrom('app.message_revision')
      .select(['content', 'reason'])
      .where('message_id', '=', message.id)
      .execute()
    expect(revisions).toEqual([{ content: 'Helo', reason: 'edited' }])
  })

  it('should apply the same edit sent twice once', async () => {
    const { room, jane } = await setUp()
    const message = await postTestMessage(testDatabase.db, jane, { roomId: room.id })
    const edit = { messageId: message.id, content: 'Once', editedAt: new Date(), editBaseAt: null }

    await run((trx) => editMessage(trx, jane, edit))
    await run((trx) => editMessage(trx, jane, edit))

    const revisions = await testDatabase.db
      .selectFrom('app.message_revision')
      .select('id')
      .where('message_id', '=', message.id)
      .execute()
    expect(revisions).toHaveLength(1)
  })

  it('should reject an edit made against an older version, keeping the newer text', async () => {
    const { room, jane } = await setUp()
    const message = await postTestMessage(testDatabase.db, jane, { roomId: room.id })
    const phoneEditAt = new Date(Date.now() - 1000)
    await run((trx) =>
      editMessage(trx, jane, {
        messageId: message.id,
        content: 'From the phone',
        editedAt: phoneEditAt,
        editBaseAt: null,
      }),
    )

    await expect(
      run((trx) =>
        editMessage(trx, jane, {
          messageId: message.id,
          content: 'From the tablet',
          editedAt: new Date(),
          editBaseAt: null,
        }),
      ),
    ).rejects.toThrow(EditedElsewhereError)

    const current = await testDatabase.db
      .selectFrom('sync.message')
      .select('content')
      .where('id', '=', message.id)
      .executeTakeFirstOrThrow()
    expect(current.content).toBe('From the phone')
  })

  it('should count a replayed edit as applied even with a device clock ahead of the backend', async () => {
    const { room, jane } = await setUp()
    const message = await postTestMessage(testDatabase.db, jane, { roomId: room.id })
    const edit = { messageId: message.id, content: 'Ahead', editedAt: new Date(Date.now() + 60_000), editBaseAt: null }

    await run((trx) => editMessage(trx, jane, edit))
    await new Promise((resolve) => setTimeout(resolve, 5))

    await expect(run((trx) => editMessage(trx, jane, edit))).resolves.toMatchObject({ content: 'Ahead' })
  })

  it('should count a replayed edit as applied after the word list changed', async () => {
    const { room, jane, organisation, ownerActor } = await setUp()
    const message = await postTestMessage(testDatabase.db, jane, { roomId: room.id })
    const edit = { messageId: message.id, content: 'Fresh words', editedAt: new Date(), editBaseAt: null }
    await run((trx) => editMessage(trx, jane, edit))

    await run((trx) => setBlockedWords(trx, ownerActor, { organisationId: organisation.id, words: ['fresh'] }))

    await expect(run((trx) => editMessage(trx, jane, edit))).resolves.toMatchObject({ content: 'Fresh words' })
  })

  it('should reject a replay of an edit that arrives after a newer edit', async () => {
    const { room, jane } = await setUp()
    const message = await postTestMessage(testDatabase.db, jane, { roomId: room.id })
    const first = { messageId: message.id, content: 'First', editedAt: new Date(Date.now() - 1000), editBaseAt: null }
    await run((trx) => editMessage(trx, jane, first))
    await run((trx) =>
      editMessage(trx, jane, {
        messageId: message.id,
        content: 'Second',
        editedAt: new Date(),
        editBaseAt: first.editedAt,
      }),
    )

    await expect(run((trx) => editMessage(trx, jane, first))).rejects.toThrow(EditedElsewhereError)
  })

  it('should answer NotFoundError when the room was deleted', async () => {
    const { room, jane } = await setUp()
    const message = await postTestMessage(testDatabase.db, jane, { roomId: room.id })
    await testDatabase.db.updateTable('app.room').set({ deleted_at: new Date() }).where('id', '=', room.id).execute()

    await expect(
      run((trx) =>
        editMessage(trx, jane, { messageId: message.id, content: 'x', editedAt: new Date(), editBaseAt: null }),
      ),
    ).rejects.toThrow(NotFoundError)
    await expect(run((trx) => deleteMessage(trx, jane, { messageId: message.id }))).rejects.toThrow(NotFoundError)
  })

  it('should accept an edit made against the latest version', async () => {
    const { room, jane } = await setUp()
    const message = await postTestMessage(testDatabase.db, jane, { roomId: room.id })
    const firstEditAt = new Date(Date.now() - 1000)
    await run((trx) =>
      editMessage(trx, jane, { messageId: message.id, content: 'First', editedAt: firstEditAt, editBaseAt: null }),
    )

    const edited = await run((trx) =>
      editMessage(trx, jane, {
        messageId: message.id,
        content: 'Second',
        editedAt: new Date(),
        editBaseAt: firstEditAt,
      }),
    )

    expect(edited.content).toBe('Second')
  })

  it('should refuse someone who is not the author, even an admin', async () => {
    const { room, jane, ownerActor } = await setUp()
    const message = await postTestMessage(testDatabase.db, jane, { roomId: room.id })

    await expect(
      run((trx) =>
        editMessage(trx, ownerActor, { messageId: message.id, content: 'x', editedAt: new Date(), editBaseAt: null }),
      ),
    ).rejects.toThrow(ForbiddenError)
  })

  it('should refuse an author who has left the room', async () => {
    const { room, jane, reload } = await setUp()
    const message = await postTestMessage(testDatabase.db, jane, { roomId: room.id })
    await run((trx) => leaveRoom(trx, jane, { roomId: room.id }))

    await expect(
      run(async (trx) =>
        editMessage(trx, await reload(jane), {
          messageId: message.id,
          content: 'x',
          editedAt: new Date(),
          editBaseAt: null,
        }),
      ),
    ).rejects.toThrow(ForbiddenError)
  })

  it('should refuse to edit a deleted message', async () => {
    const { room, jane } = await setUp()
    const message = await postTestMessage(testDatabase.db, jane, { roomId: room.id })
    await run((trx) => deleteMessage(trx, jane, { messageId: message.id }))

    await expect(
      run((trx) =>
        editMessage(trx, jane, { messageId: message.id, content: 'x', editedAt: new Date(), editBaseAt: null }),
      ),
    ).rejects.toThrow(MessageDeletedError)
  })
})

describe('deleteMessage', () => {
  it('should blank the text, keep the row and archive what it said', async () => {
    const { room, jane } = await setUp()
    const message = await postTestMessage(testDatabase.db, jane, { roomId: room.id, content: 'Secret' })

    const deleted = await run((trx) => deleteMessage(trx, jane, { messageId: message.id }))

    expect(deleted).toMatchObject({ content: '', seq: message.seq })
    expect(deleted.deleted_at).toBeInstanceOf(Date)
    const revisions = await testDatabase.db
      .selectFrom('app.message_revision')
      .select(['content', 'reason'])
      .where('message_id', '=', message.id)
      .execute()
    expect(revisions).toEqual([{ content: 'Secret', reason: 'deleted' }])
  })

  it('should let an author delete their message after leaving the room', async () => {
    const { room, jane, reload } = await setUp()
    const message = await postTestMessage(testDatabase.db, jane, { roomId: room.id })
    await run((trx) => leaveRoom(trx, jane, { roomId: room.id }))

    await expect(
      run(async (trx) => deleteMessage(trx, await reload(jane), { messageId: message.id })),
    ).resolves.toBeDefined()
  })

  it('should let an admin delete anyone message, say who did, and record it in the audit log', async () => {
    const { room, jane, ownerActor, organisation } = await setUp()
    const message = await postTestMessage(testDatabase.db, jane, { roomId: room.id })

    const deleted = await run((trx) => deleteMessage(trx, ownerActor, { messageId: message.id }))

    expect(deleted.deleted_by_user_id).toBe(ownerActor.userId)

    const events = await testDatabase.db
      .selectFrom('app.audit_event')
      .select('action')
      .where('organisation_id', '=', organisation.id)
      .where('subject_id', '=', message.id)
      .execute()
    expect(events).toEqual([{ action: 'message.delete_any' }])
  })

  it('should refuse a member deleting someone else message', async () => {
    const { room, jane, sam } = await setUp()
    const message = await postTestMessage(testDatabase.db, jane, { roomId: room.id })

    await expect(run((trx) => deleteMessage(trx, sam, { messageId: message.id }))).rejects.toThrow(ForbiddenError)
  })

  it('should change nothing when deleting twice', async () => {
    const { room, jane } = await setUp()
    const message = await postTestMessage(testDatabase.db, jane, { roomId: room.id })

    await run((trx) => deleteMessage(trx, jane, { messageId: message.id }))
    await run((trx) => deleteMessage(trx, jane, { messageId: message.id }))

    const revisions = await testDatabase.db
      .selectFrom('app.message_revision')
      .select('id')
      .where('message_id', '=', message.id)
      .execute()
    expect(revisions).toHaveLength(1)
    expect(await readAuditEvents(testDatabase.db, message.id)).toMatchObject([
      { action: 'message.delete', actor_user_id: jane.userId },
    ])
  })
})
