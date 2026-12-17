import makeKeyedId from '@jalwa/shared/ids/makeKeyedId'
import { NotificationLevel } from '@jalwa/shared/preferences'
import { WorkspaceRole } from '@jalwa/shared/roles'
import type { Transaction } from 'kysely'
import { describe, expect, it } from 'vitest'

import type { Database } from '../../../../src/database/types.ts'
import saveMessage from '../../../../src/domains/preferences/saveMessage.ts'
import setRoomPreference from '../../../../src/domains/preferences/setRoomPreference.ts'
import setUserPreference from '../../../../src/domains/preferences/setUserPreference.ts'
import unsaveMessage from '../../../../src/domains/preferences/unsaveMessage.ts'
import setRoomAdmin from '../../../../src/domains/rooms/setRoomAdmin.ts'
import hidePerson from '../../../../src/domains/safety/hidePerson.ts'
import showPerson from '../../../../src/domains/safety/showPerson.ts'
import CannotHideAdminError from '../../../../src/errors/CannotHideAdminError.ts'
import ForbiddenError from '../../../../src/errors/ForbiddenError.ts'
import InvalidEmojiError from '../../../../src/errors/InvalidEmojiError.ts'
import InvalidIdError from '../../../../src/errors/InvalidIdError.ts'
import ValidationError from '../../../../src/errors/ValidationError.ts'
import loadActor from '../../../../src/permissions/loadActor.ts'
import addTestWorkspaceMember from '../../../harness/factories/addTestWorkspaceMember.ts'
import createTestOrganisation from '../../../harness/factories/createTestOrganisation.ts'
import createTestRoom from '../../../harness/factories/createTestRoom.ts'
import postTestMessage from '../../../harness/factories/postTestMessage.ts'
import setupTestDatabase from '../../../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

const run = <T>(action: (trx: Transaction<Database>) => Promise<T>) => testDatabase.db.transaction().execute(action)

const setUp = async () => {
  const { organisation, workspace, ownerActor } = await createTestOrganisation(testDatabase.db)
  const addMember = (role = WorkspaceRole.member) =>
    addTestWorkspaceMember(testDatabase.db, { organisationId: organisation.id, workspaceId: workspace.id, role })
  const [janeMember, samMember] = await Promise.all([addMember(), addMember()])
  const room = await createTestRoom(testDatabase.db, ownerActor, {
    workspaceId: workspace.id,
    memberUserIds: [janeMember.userId, samMember.userId],
  })
  const [jane, sam] = await Promise.all([
    loadActor(testDatabase.db, janeMember.userId),
    loadActor(testDatabase.db, samMember.userId),
  ])
  return { organisation, workspace, ownerActor, room, jane, sam, addMember }
}

describe('setRoomPreference', () => {
  it('should keep fields left out, and let the later change win', async () => {
    const { room, jane } = await setUp()
    const id = makeKeyedId('room_preference', jane.userId, room.id)
    const set = (changes: Parameters<typeof setRoomPreference>[2]['changes'], updatedAt: Date) =>
      run((trx) => setRoomPreference(trx, jane, { id, roomId: room.id, changes, updatedAt }))

    await set({ pinned: true }, new Date(Date.now() - 3000))
    await set({ notificationLevel: NotificationLevel.mentions }, new Date(Date.now() - 1000))
    await set({ pinned: false }, new Date(Date.now() - 2000))

    const preference = await testDatabase.db
      .selectFrom('sync.room_preference')
      .selectAll()
      .where('id', '=', id)
      .executeTakeFirstOrThrow()
    expect(preference).toMatchObject({ pinned: true, notification_level: NotificationLevel.mentions })
  })

  it('should mark a room unread from a message, and clear the message with the mark', async () => {
    const { room, jane } = await setUp()
    const id = makeKeyedId('room_preference', jane.userId, room.id)
    const set = (changes: Parameters<typeof setRoomPreference>[2]['changes']) =>
      run((trx) => setRoomPreference(trx, jane, { id, roomId: room.id, changes, updatedAt: new Date() }))
    const read = () =>
      testDatabase.db
        .selectFrom('sync.room_preference')
        .select(['marked_unread', 'unread_from_seq'])
        .where('id', '=', id)
        .executeTakeFirstOrThrow()

    await set({ markedUnread: true, unreadFromSeq: 3 })
    const marked = await read()
    await set({ markedUnread: false, unreadFromSeq: null })

    expect(marked).toEqual({ marked_unread: true, unread_from_seq: 3 })
    expect(await read()).toEqual({ marked_unread: false, unread_from_seq: null })
  })

  it('should refuse a room the person cannot read, and an id not made from the person and room', async () => {
    const { room, jane, addMember } = await setUp()
    const outsider = await addMember()

    await expect(
      run((trx) =>
        setRoomPreference(trx, outsider.actor, {
          id: makeKeyedId('room_preference', outsider.userId, room.id),
          roomId: room.id,
          changes: { pinned: true },
          updatedAt: new Date(),
        }),
      ),
    ).rejects.toThrow(ForbiddenError)
    await expect(
      run((trx) =>
        setRoomPreference(trx, jane, { id: crypto.randomUUID(), roomId: room.id, changes: {}, updatedAt: new Date() }),
      ),
    ).rejects.toThrow(InvalidIdError)
  })
})

describe('setUserPreference', () => {
  const set = (
    actor: Parameters<typeof setUserPreference>[1],
    changes: Parameters<typeof setUserPreference>[2]['changes'],
  ) =>
    run((trx) =>
      setUserPreference(trx, actor, {
        id: makeKeyedId('user_preference', actor.userId),
        changes,
        updatedAt: new Date(),
      }),
    )

  it('should save quick reactions in order, once each', async () => {
    const { jane } = await setUp()

    await set(jane, { quickReactions: ['🎉', '👍', '🎉'] })

    const preference = await testDatabase.db
      .selectFrom('sync.user_preference')
      .select('quick_reactions')
      .where('user_id', '=', jane.userId)
      .executeTakeFirstOrThrow()
    expect(preference.quick_reactions).toEqual(['🎉', '👍'])
  })

  it('should refuse more than six quick reactions, or something that is not an emoji', async () => {
    const { jane } = await setUp()

    await expect(set(jane, { quickReactions: ['👍', '❤️', '😂', '😮', '😢', '🙏', '🎉'] })).rejects.toThrow(
      InvalidEmojiError,
    )
    await expect(set(jane, { quickReactions: ['ok'] })).rejects.toThrow(InvalidEmojiError)
  })

  it('should refuse quiet hours that are not times', async () => {
    const { jane } = await setUp()

    await expect(set(jane, { quietHoursStart: '25:00' })).rejects.toThrow(ValidationError)
  })
})

describe('saved messages', () => {
  it('should save a message with a reminder, and unsave it', async () => {
    const { room, jane, ownerActor } = await setUp()
    const message = await postTestMessage(testDatabase.db, ownerActor, { roomId: room.id })
    const id = makeKeyedId('saved_message', jane.userId, message.id)
    const remindAt = new Date(Date.now() + 60 * 60 * 1000)

    await run((trx) => saveMessage(trx, jane, { id, messageId: message.id, remindAt, savedAt: new Date() }))
    const saved = await testDatabase.db
      .selectFrom('sync.saved_message')
      .selectAll()
      .where('id', '=', id)
      .executeTakeFirstOrThrow()
    expect(saved.remind_at).toEqual(remindAt)

    await run((trx) => unsaveMessage(trx, jane, { messageId: message.id }))
    expect(await testDatabase.db.selectFrom('sync.saved_message').select('id').where('id', '=', id).execute()).toEqual(
      [],
    )

    // Mark as done pressed on its notification afterwards
    await run((trx) =>
      saveMessage(trx, jane, { id, messageId: message.id, completedAt: new Date(), savedAt: new Date() }),
    )
    expect(await testDatabase.db.selectFrom('sync.saved_message').select('id').where('id', '=', id).execute()).toEqual(
      [],
    )
  })

  it('should refuse saving a message in a room the person cannot read', async () => {
    const { room, ownerActor, addMember } = await setUp()
    const outsider = await addMember()
    const message = await postTestMessage(testDatabase.db, ownerActor, { roomId: room.id })

    await expect(
      run((trx) =>
        saveMessage(trx, outsider.actor, {
          id: makeKeyedId('saved_message', outsider.userId, message.id),
          messageId: message.id,
          savedAt: new Date(),
        }),
      ),
    ).rejects.toThrow(ForbiddenError)
  })
})

describe('hidePerson', () => {
  const hide = (actor: Parameters<typeof hidePerson>[1], hiddenUserId: string) =>
    run((trx) => hidePerson(trx, actor, { id: makeKeyedId('hidden_person', actor.userId, hiddenUserId), hiddenUserId }))

  it('should hide a member for the actor only, and show them again', async () => {
    const { jane, sam } = await setUp()

    await hide(jane, sam.userId)
    await hide(jane, sam.userId)
    const rows = await testDatabase.db
      .selectFrom('sync.hidden_person')
      .selectAll()
      .where('hidden_user_id', '=', sam.userId)
      .execute()
    expect(rows).toEqual([expect.objectContaining({ user_id: jane.userId })])

    await run((trx) => showPerson(trx, jane, { hiddenUserId: sam.userId }))
    expect(
      await testDatabase.db
        .selectFrom('sync.hidden_person')
        .select('id')
        .where('hidden_user_id', '=', sam.userId)
        .execute(),
    ).toEqual([])
  })

  it('should refuse hiding an admin of the workspace or of a room the actor is in', async () => {
    const { room, jane, sam, ownerActor } = await setUp()

    await expect(hide(jane, ownerActor.userId)).rejects.toThrow(CannotHideAdminError)

    await run((trx) => setRoomAdmin(trx, ownerActor, { roomId: room.id, userId: sam.userId, admin: true }))
    await expect(hide(jane, sam.userId)).rejects.toThrow(CannotHideAdminError)
  })

  it('should refuse hiding oneself', async () => {
    const { jane } = await setUp()

    await expect(hide(jane, jane.userId)).rejects.toThrow(ValidationError)
  })
})
