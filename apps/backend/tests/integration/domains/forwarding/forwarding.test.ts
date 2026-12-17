import { AttachmentKind } from '@jalwa/shared/messages'
import type { Actor } from '@jalwa/shared/permissions/Actor'
import { RoomPostPermission } from '@jalwa/shared/rooms'
import type { Transaction } from 'kysely'
import { describe, expect, it } from 'vitest'

import type { Database } from '../../../../src/database/types.ts'
import addAttachment from '../../../../src/domains/files/addAttachment.ts'
import requestFileUpload from '../../../../src/domains/files/requestFileUpload.ts'
import forwardMessage from '../../../../src/domains/forwarding/forwardMessage.ts'
import forwardMessages from '../../../../src/domains/forwarding/forwardMessages.ts'
import linkAccount from '../../../../src/domains/members/linkAccount.ts'
import deleteMessage from '../../../../src/domains/messages/deleteMessage.ts'
import editMessage from '../../../../src/domains/messages/editMessage.ts'
import createPoll from '../../../../src/domains/polls/createPoll.ts'
import addRoomMembers from '../../../../src/domains/rooms/addRoomMembers.ts'
import updateRoom from '../../../../src/domains/rooms/updateRoom.ts'
import ForbiddenError from '../../../../src/errors/ForbiddenError.ts'
import ForwardMismatchError from '../../../../src/errors/ForwardMismatchError.ts'
import ForwardNotAllowedError from '../../../../src/errors/ForwardNotAllowedError.ts'
import IdConflictError from '../../../../src/errors/IdConflictError.ts'
import loadActor from '../../../../src/permissions/loadActor.ts'
import createTestStorage from '../../../harness/createTestStorage.ts'
import addTestWorkspaceMember from '../../../harness/factories/addTestWorkspaceMember.ts'
import createTestOrganisation from '../../../harness/factories/createTestOrganisation.ts'
import createTestRoom from '../../../harness/factories/createTestRoom.ts'
import postTestMessage from '../../../harness/factories/postTestMessage.ts'
import setupTestDatabase from '../../../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()
const storage = createTestStorage()

const run = <T>(action: (trx: Transaction<Database>) => Promise<T>) => testDatabase.db.transaction().execute(action)

const setUp = async () => {
  const { organisation, workspace, ownerActor } = await createTestOrganisation(testDatabase.db)
  const member = await addTestWorkspaceMember(testDatabase.db, {
    organisationId: organisation.id,
    workspaceId: workspace.id,
  })
  const source = await createTestRoom(testDatabase.db, ownerActor, {
    workspaceId: workspace.id,
    memberUserIds: [member.userId],
    name: 'Staff',
  })
  const target = await createTestRoom(testDatabase.db, ownerActor, {
    workspaceId: workspace.id,
    memberUserIds: [member.userId],
    name: 'Parents',
  })
  const jane = await loadActor(testDatabase.db, member.userId)
  const original = await postTestMessage(testDatabase.db, ownerActor, { roomId: source.id, content: 'Trip on Friday' })

  const forward = (
    actor: Actor,
    sourceMessageId: string,
    roomId: string,
    extra: { content?: string; forwardId?: string; messageId?: string; attachmentIds?: string[] } = {},
  ) =>
    run((trx) =>
      forwardMessage(trx, actor, {
        messageId: extra.messageId ?? crypto.randomUUID(),
        forwardId: extra.forwardId ?? crypto.randomUUID(),
        sourceMessageId,
        roomId,
        content: extra.content,
        attachmentIds: extra.attachmentIds,
        clientCreatedAt: new Date(),
      }),
    )

  return { organisation, workspace, ownerActor, jane, source, target, original, forward, member }
}

describe('forwardMessage', () => {
  it('should post a copy with the original author and time beside it', async () => {
    const { jane, target, original, ownerActor, forward } = await setUp()

    const row = await forward(jane, original.id, target.id)

    const copy = await testDatabase.db
      .selectFrom('sync.message')
      .selectAll()
      .where('id', '=', row.message_id)
      .executeTakeFirstOrThrow()
    expect(copy).toMatchObject({ room_id: target.id, author_user_id: jane.userId, content: 'Trip on Friday' })
    expect(row).toMatchObject({
      original_message_id: original.id,
      original_author_user_id: ownerActor.userId,
      original_created_at: original.client_created_at,
    })
  })

  it('should keep the first original when forwarding a forward', async () => {
    const { workspace, ownerActor, jane, target, original, forward } = await setUp()
    const third = await createTestRoom(testDatabase.db, ownerActor, {
      workspaceId: workspace.id,
      memberUserIds: [jane.userId],
      name: 'Third',
    })
    const first = await forward(jane, original.id, target.id)

    const second = await forward(await loadActor(testDatabase.db, jane.userId), first.message_id, third.id)

    expect(second.original_message_id).toBe(original.id)
    expect(second.original_author_user_id).toBe(ownerActor.userId)
  })

  it('should share the original files', async () => {
    const { organisation, ownerActor, jane, target, original, forward } = await setUp()
    const fileId = crypto.randomUUID()
    const { uploadUrl } = await run((trx) =>
      requestFileUpload(trx, ownerActor, storage, {
        fileId,
        organisationId: organisation.id,
        contentType: 'text/plain',
        sizeBytes: 4,
      }),
    )
    await fetch(uploadUrl, { method: 'PUT', body: 'trip', headers: { 'content-type': 'text/plain' } })
    await run((trx) =>
      addAttachment(trx, ownerActor, storage, {
        id: crypto.randomUUID(),
        messageId: original.id,
        storedFileId: fileId,
        position: 0,
        kind: AttachmentKind.file,
        name: 'trip.txt',
        thumbhash: '1QcSHQRnh493V4dIh4eXh1h4kJUI',
        waveform: [0, 255],
      }),
    )

    const row = await forward(jane, original.id, target.id)

    const copied = await testDatabase.db
      .selectFrom('sync.attachment')
      .selectAll()
      .where('message_id', '=', row.message_id)
      .execute()
    expect(copied).toEqual([
      expect.objectContaining({
        stored_file_id: fileId,
        room_id: target.id,
        name: 'trip.txt',
        thumbhash: '1QcSHQRnh493V4dIh4eXh1h4kJUI',
        waveform: [0, 255],
      }),
    ])
  })

  it('should refuse a copied file whose id is already taken, rather than fail', async () => {
    const { organisation, ownerActor, jane, target, original, forward } = await setUp()
    const fileId = crypto.randomUUID()
    const takenId = crypto.randomUUID()
    const { uploadUrl } = await run((trx) =>
      requestFileUpload(trx, ownerActor, storage, {
        fileId,
        organisationId: organisation.id,
        contentType: 'text/plain',
        sizeBytes: 4,
      }),
    )
    await fetch(uploadUrl, { method: 'PUT', body: 'trip', headers: { 'content-type': 'text/plain' } })
    await run((trx) =>
      addAttachment(trx, ownerActor, storage, {
        id: takenId,
        messageId: original.id,
        storedFileId: fileId,
        position: 0,
        kind: AttachmentKind.file,
        name: 'trip.txt',
      }),
    )

    await expect(forward(jane, original.id, target.id, { attachmentIds: [takenId] })).rejects.toThrow(IdConflictError)
  })

  it('should count the same forward sent twice as one', async () => {
    const { jane, target, original, forward } = await setUp()
    const ids = { forwardId: crypto.randomUUID(), messageId: crypto.randomUUID() }

    const first = await forward(jane, original.id, target.id, ids)
    const second = await forward(jane, original.id, target.id, ids)

    expect(second).toEqual(first)
  })

  it('should refuse a copy whose text differs from the original', async () => {
    const { jane, target, original, forward } = await setUp()

    await expect(forward(jane, original.id, target.id, { content: 'Trip cancelled' })).rejects.toThrow(
      ForwardMismatchError,
    )
  })

  it('should refuse editing a copy, which would change what its original author said', async () => {
    const { jane, target, original, forward } = await setUp()
    const row = await forward(jane, original.id, target.id)

    const edit = run((trx) =>
      editMessage(trx, jane, {
        messageId: row.message_id,
        content: 'Trip cancelled',
        editedAt: new Date(),
        editBaseAt: null,
      }),
    )

    await expect(edit).rejects.toBeInstanceOf(ForbiddenError)
  })

  it('should delete every copy when the original is deleted', async () => {
    const { ownerActor, jane, target, original, forward } = await setUp()
    const row = await forward(jane, original.id, target.id)

    await run((trx) => deleteMessage(trx, ownerActor, { messageId: original.id }))

    const copy = await testDatabase.db
      .selectFrom('sync.message')
      .select(['content', 'deleted_at'])
      .where('id', '=', row.message_id)
      .executeTakeFirstOrThrow()
    expect(copy.content).toBe('')
    expect(copy.deleted_at).toBeInstanceOf(Date)
  })

  it('should refuse forwarding from a room that turned forwarding off', async () => {
    const { ownerActor, jane, source, target, original, forward } = await setUp()
    await run((trx) => updateRoom(trx, ownerActor, { roomId: source.id, allowForwarding: false }))

    await expect(forward(jane, original.id, target.id)).rejects.toThrow(ForwardNotAllowedError)
  })

  it('should refuse forwarding a poll', async () => {
    const { ownerActor, jane, target, original, forward } = await setUp()
    await run((trx) =>
      createPoll(trx, ownerActor, {
        id: crypto.randomUUID(),
        messageId: original.id,
        question: 'Coming?',
        options: [
          { id: 'y', text: 'Yes' },
          { id: 'n', text: 'No' },
        ],
        allowsMultiple: false,
      }),
    )

    await expect(forward(jane, original.id, target.id)).rejects.toThrow(ForwardNotAllowedError)
  })

  it('should refuse forwarding a linked account message', async () => {
    const { organisation, workspace, ownerActor, source, target, forward } = await setUp()
    const pupil = await addTestWorkspaceMember(testDatabase.db, {
      organisationId: organisation.id,
      workspaceId: workspace.id,
    })
    const parent = await addTestWorkspaceMember(testDatabase.db, {
      organisationId: organisation.id,
      workspaceId: workspace.id,
    })
    await run((trx) =>
      linkAccount(trx, ownerActor, {
        workspaceId: workspace.id,
        linkedUserId: pupil.userId,
        mainUserId: parent.userId,
      }),
    )
    await run((trx) => addRoomMembers(trx, ownerActor, { roomId: source.id, userIds: [pupil.userId] }))
    const pupilMessage = await postTestMessage(testDatabase.db, await loadActor(testDatabase.db, pupil.userId), {
      roomId: source.id,
    })

    await expect(forward(ownerActor, pupilMessage.id, target.id)).rejects.toThrow(ForwardNotAllowedError)
  })

  it('should refuse forwarding to another organisation', async () => {
    const { ownerActor, original, forward } = await setUp()
    const other = await createTestOrganisation(testDatabase.db, { ownerUserId: ownerActor.userId })
    const elsewhere = await createTestRoom(testDatabase.db, await loadActor(testDatabase.db, ownerActor.userId), {
      workspaceId: other.workspace.id,
    })

    await expect(
      forward(await loadActor(testDatabase.db, ownerActor.userId), original.id, elsewhere.id),
    ).rejects.toThrow(ForwardNotAllowedError)
  })

  it('should refuse a member forwarding into a broadcast room, and anyone who cannot read the source', async () => {
    const { organisation, workspace, ownerActor, jane, target, original, forward } = await setUp()
    await run((trx) => updateRoom(trx, ownerActor, { roomId: target.id, postPermission: RoomPostPermission.admins }))
    await expect(forward(jane, original.id, target.id)).rejects.toThrow(ForbiddenError)

    const outsider = await addTestWorkspaceMember(testDatabase.db, {
      organisationId: organisation.id,
      workspaceId: workspace.id,
    })
    await expect(forward(outsider.actor, original.id, target.id)).rejects.toThrow(ForbiddenError)
  })
})

describe('forwardMessages', () => {
  it('should forward several messages to each room in the order given', async () => {
    const { workspace, ownerActor, jane, source, target, original } = await setUp()
    const third = await createTestRoom(testDatabase.db, ownerActor, {
      workspaceId: workspace.id,
      memberUserIds: [jane.userId],
      name: 'Third',
    })
    const later = await postTestMessage(testDatabase.db, ownerActor, { roomId: source.id, content: 'Bring lunch' })

    // Loaded again, as it joined the third room after it was loaded
    const janeNow = await loadActor(testDatabase.db, jane.userId)

    await run((trx) =>
      forwardMessages(trx, janeNow, { messageIds: [original.id, later.id], roomIds: [third.id, target.id, target.id] }),
    )

    for (const roomId of [target.id, third.id]) {
      const copies = await testDatabase.db
        .selectFrom('sync.message')
        .select('content')
        .where('room_id', '=', roomId)
        .orderBy('seq')
        .execute()
      expect(copies.map((copy) => copy.content)).toEqual(['Trip on Friday', 'Bring lunch'])
    }
  })

  it('should forward none when one of them cannot be forwarded', async () => {
    const { ownerActor, jane, source, target, original } = await setUp()
    const poll = await postTestMessage(testDatabase.db, ownerActor, { roomId: source.id, content: 'Which day?' })
    await run((trx) =>
      createPoll(trx, ownerActor, {
        id: crypto.randomUUID(),
        messageId: poll.id,
        question: 'Which day?',
        options: [
          { id: 'f', text: 'Friday' },
          { id: 'm', text: 'Monday' },
        ],
        allowsMultiple: false,
      }),
    )

    await expect(
      run((trx) => forwardMessages(trx, jane, { messageIds: [original.id, poll.id], roomIds: [target.id] })),
    ).rejects.toThrow(ForwardNotAllowedError)

    const copies = await testDatabase.db
      .selectFrom('sync.message')
      .select('id')
      .where('room_id', '=', target.id)
      .execute()
    expect(copies).toEqual([])
  })
})
