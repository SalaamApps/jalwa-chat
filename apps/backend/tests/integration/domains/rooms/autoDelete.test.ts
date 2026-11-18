import { MessageRevisionReason } from '@jalwa/shared/messages'
import { sql, type Transaction } from 'kysely'
import { describe, expect, it } from 'vitest'

import type { Database } from '../../../../src/database/types.ts'
import openSupportConversation from '../../../../src/domains/support/openSupportConversation.ts'
import setRoomAdmin from '../../../../src/domains/rooms/setRoomAdmin.ts'
import updateRoom from '../../../../src/domains/rooms/updateRoom.ts'
import ForbiddenError from '../../../../src/errors/ForbiddenError.ts'
import ValidationError from '../../../../src/errors/ValidationError.ts'
import deleteDueRoomsJob from '../../../../src/jobs/kinds/deleteDueRoomsJob.ts'
import removeExpiredMessagesJob from '../../../../src/jobs/kinds/removeExpiredMessagesJob.ts'
import removeRoomContentJob from '../../../../src/jobs/kinds/removeRoomContentJob.ts'
import loadActor from '../../../../src/permissions/loadActor.ts'
import createRecordingMailer from '../../../harness/createRecordingMailer.ts'
import createTestStorage from '../../../harness/createTestStorage.ts'
import postTestMessage from '../../../harness/factories/postTestMessage.ts'
import setUpRoomWithMembers from '../../../harness/factories/setUpRoomWithMembers.ts'
import setupTestDatabase from '../../../harness/setupTestDatabase.ts'
import createRecordingPushSender from '../../../harness/createRecordingPushSender.ts'

const testDatabase = setupTestDatabase()

const run = <Result>(action: (trx: Transaction<Database>) => Promise<Result>) =>
  testDatabase.db.transaction().execute(action)

const jobContext = () => ({
  db: testDatabase.db,
  mailer: createRecordingMailer(),
  storage: createTestStorage(),
  push: createRecordingPushSender().push,
})

const react = (message: { id: string; room_id: string; workspace_id: string; week: string }, userId: string) =>
  testDatabase.db
    .insertInto('sync.message_reaction')
    .values({
      id: crypto.randomUUID(),
      message_id: message.id,
      room_id: message.room_id,
      workspace_id: message.workspace_id,
      room_period_id: null,
      thread_user_id: null,
      todo_sender_id: null,
      week: message.week,
      user_id: userId,
      emoji: '👍',
      reacted_at: new Date(),
    })
    .execute()

const save = (message: { id: string; room_id: string }, userId: string) =>
  testDatabase.db
    .insertInto('sync.saved_message')
    .values({
      id: crypto.randomUUID(),
      user_id: userId,
      message_id: message.id,
      room_id: message.room_id,
      remind_at: null,
      saved_at: new Date(),
    })
    .execute()

const countRows = async (table: 'sync.message' | 'sync.message_reaction' | 'sync.saved_message', messageId: string) =>
  (
    await testDatabase.db
      .selectFrom(table)
      .select('id')
      .where(table === 'sync.message' ? 'id' : 'message_id', '=', messageId)
      .execute()
  ).length

describe('auto-delete', () => {
  it('should archive and remove a message past its time, with its reactions and saves, and keep newer ones', async () => {
    const { ownerActor, room, jane } = await setUpRoomWithMembers(testDatabase.db)
    await run((trx) => updateRoom(trx, ownerActor, { roomId: room.id, autoDeleteHours: 24 }))
    const old = await postTestMessage(testDatabase.db, jane, { roomId: room.id, content: 'Gone soon' })
    const recent = await postTestMessage(testDatabase.db, jane, { roomId: room.id, content: 'Still here' })
    await react(old, jane.userId)
    await save(old, jane.userId)
    expect(old.expires_at?.getTime()).toBeGreaterThan(Date.now() + 23 * 60 * 60 * 1000)
    await sql`UPDATE sync.message SET expires_at = now() - interval '1 minute' WHERE id = ${old.id}`.execute(
      testDatabase.db,
    )

    await removeExpiredMessagesJob.run(jobContext(), {})

    expect(await countRows('sync.message', old.id)).toBe(0)
    expect(await countRows('sync.message_reaction', old.id)).toBe(0)
    expect(await countRows('sync.saved_message', old.id)).toBe(0)
    expect(await countRows('sync.message', recent.id)).toBe(1)
    const archive = await testDatabase.db
      .selectFrom('app.message_revision')
      .select(['content', 'reason'])
      .where('message_id', '=', old.id)
      .execute()
    expect(archive).toEqual([{ content: 'Gone soon', reason: MessageRevisionReason.expired }])
  })

  it('should turn forwarding off when auto-delete is turned on, unless the change says otherwise', async () => {
    const { ownerActor, room } = await setUpRoomWithMembers(testDatabase.db)

    const turnedOn = await run((trx) => updateRoom(trx, ownerActor, { roomId: room.id, autoDeleteHours: 24 }))
    const forwardingBack = await run((trx) =>
      updateRoom(trx, ownerActor, { roomId: room.id, autoDeleteHours: 48, allowForwarding: true }),
    )

    expect(turnedOn.allow_forwarding).toBe(false)
    expect(forwardingBack.allow_forwarding).toBe(true)
    const entry = await testDatabase.db
      .selectFrom('sync.user_room')
      .select('auto_delete_hours')
      .where('room_id', '=', room.id)
      .where('user_id', '=', ownerActor.userId)
      .executeTakeFirstOrThrow()
    expect(entry.auto_delete_hours).toBe(48)
  })

  it('should refuse a deletion day in the past, and auto-delete on a support conversation', async () => {
    const { ownerActor, room, workspace, jane } = await setUpRoomWithMembers(testDatabase.db)
    const support = await run((trx) => openSupportConversation(trx, jane, { workspaceId: workspace.id }))

    await expect(
      run((trx) => updateRoom(trx, ownerActor, { roomId: room.id, deleteAt: new Date(Date.now() - 1000) })),
    ).rejects.toBeInstanceOf(ValidationError)
    await expect(
      run((trx) => updateRoom(trx, ownerActor, { roomId: support.id, autoDeleteHours: 24 })),
    ).rejects.toBeInstanceOf(ValidationError)
  })
})

describe('rooms that delete themselves', () => {
  it('should take the room off every list on its day, then archive and remove what was in it', async () => {
    const { ownerActor, room, jane } = await setUpRoomWithMembers(testDatabase.db)
    await run((trx) =>
      updateRoom(trx, ownerActor, { roomId: room.id, deleteAt: new Date(Date.now() + 60 * 60 * 1000) }),
    )
    const message = await postTestMessage(testDatabase.db, jane, { roomId: room.id, content: 'Last words' })
    await react(message, jane.userId)
    await sql`UPDATE app.room SET delete_at = now() - interval '1 minute' WHERE id = ${room.id}`.execute(
      testDatabase.db,
    )

    await deleteDueRoomsJob.run(jobContext(), {})

    const readRoomRows = () =>
      Promise.all(
        (['sync.user_room', 'sync.room_member', 'sync.room_reader', 'sync.room_event'] as const).map(async (table) =>
          (await testDatabase.db.selectFrom(table).select('id').where('room_id', '=', room.id).execute()).map(
            () => table,
          ),
        ),
      ).then((rows) => rows.flat())
    expect(new Set(await readRoomRows())).toEqual(new Set(['sync.room_event']))
    const job = await testDatabase.db
      .selectFrom('app.job')
      .select('payload')
      .where('kind', '=', 'remove_room_content')
      .executeTakeFirstOrThrow()
    expect(job.payload).toEqual({ roomId: room.id })

    await removeRoomContentJob.run(jobContext(), { roomId: room.id })

    expect(await readRoomRows()).toEqual([])
    expect(await countRows('sync.message', message.id)).toBe(0)
    expect(await countRows('sync.message_reaction', message.id)).toBe(0)
    const archive = await testDatabase.db
      .selectFrom('app.message_revision')
      .select(['content', 'reason'])
      .where('message_id', '=', message.id)
      .execute()
    expect(archive).toEqual([{ content: 'Last words', reason: MessageRevisionReason.roomDeleted }])
  })

  it('should let only people who run the workspace choose the day, not the room admins', async () => {
    const { ownerActor, room, jane } = await setUpRoomWithMembers(testDatabase.db)
    await run((trx) => setRoomAdmin(trx, ownerActor, { roomId: room.id, userId: jane.userId, admin: true }))
    const roomAdmin = await loadActor(testDatabase.db, jane.userId)

    await expect(
      run((trx) => updateRoom(trx, roomAdmin, { roomId: room.id, deleteAt: new Date(Date.now() + 60 * 60 * 1000) })),
    ).rejects.toBeInstanceOf(ForbiddenError)
    await run((trx) => updateRoom(trx, roomAdmin, { roomId: room.id, name: 'Year 7A' }))
  })

  it('should leave a room whose day was moved later while the job was checking it', async () => {
    const { ownerActor, room } = await setUpRoomWithMembers(testDatabase.db)
    await sql`UPDATE app.room SET delete_at = now() - interval '1 minute' WHERE id = ${room.id}`.execute(
      testDatabase.db,
    )
    const postponing = await testDatabase.db.startTransaction().execute()
    await updateRoom(postponing, ownerActor, { roomId: room.id, deleteAt: new Date(Date.now() + 60 * 60 * 1000) })

    // The job reads the room as due, then waits for the postponing admin's lock
    const deleting = deleteDueRoomsJob.run(jobContext(), {})
    await new Promise((resolve) => setTimeout(resolve, 300))
    await postponing.commit().execute()
    await deleting

    const stored = await testDatabase.db
      .selectFrom('app.room')
      .select('deleted_at')
      .where('id', '=', room.id)
      .executeTakeFirstOrThrow()
    expect(stored.deleted_at).toBeNull()
  })

  it('should leave a room whose day was moved later', async () => {
    const { ownerActor, room } = await setUpRoomWithMembers(testDatabase.db)
    await run((trx) =>
      updateRoom(trx, ownerActor, { roomId: room.id, deleteAt: new Date(Date.now() + 60 * 60 * 1000) }),
    )

    await deleteDueRoomsJob.run(jobContext(), {})

    const stored = await testDatabase.db
      .selectFrom('app.room')
      .select('deleted_at')
      .where('id', '=', room.id)
      .executeTakeFirstOrThrow()
    expect(stored.deleted_at).toBeNull()
  })
})
