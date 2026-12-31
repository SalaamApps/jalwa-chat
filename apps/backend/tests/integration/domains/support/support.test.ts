import { LabelAppliesTo, LabelAudience } from '@jalwa/shared/labels'
import { WorkspaceRole } from '@jalwa/shared/roles'
import type { Transaction } from 'kysely'
import { describe, expect, it } from 'vitest'

import type { Database } from '../../../../src/database/types.ts'
import addRoomPersonLabel from '../../../../src/domains/labels/addRoomPersonLabel.ts'
import createLabel from '../../../../src/domains/labels/createLabel.ts'
import deleteMessage from '../../../../src/domains/messages/deleteMessage.ts'
import inviteMember from '../../../../src/domains/members/inviteMember.ts'
import joinWorkspace from '../../../../src/domains/members/joinWorkspace.ts'
import linkAccount from '../../../../src/domains/members/linkAccount.ts'
import setWorkspaceRole from '../../../../src/domains/members/setWorkspaceRole.ts'
import addRoomMembers from '../../../../src/domains/rooms/addRoomMembers.ts'
import setBlockedWords from '../../../../src/domains/safety/setBlockedWords.ts'
import listContentReports from '../../../../src/domains/support/listContentReports.ts'
import openSupportConversation from '../../../../src/domains/support/openSupportConversation.ts'
import reportMessage from '../../../../src/domains/support/reportMessage.ts'
import ForbiddenError from '../../../../src/errors/ForbiddenError.ts'
import NotFoundError from '../../../../src/errors/NotFoundError.ts'
import PrivateSupportConversationError from '../../../../src/errors/PrivateSupportConversationError.ts'
import setSupportPushes from '../../../../src/domains/workspaces/setSupportPushes.ts'
import setWorkspaceSupport from '../../../../src/domains/workspaces/setWorkspaceSupport.ts'
import LastSupportAdminError from '../../../../src/errors/LastSupportAdminError.ts'
import loadActor from '../../../../src/permissions/loadActor.ts'
import addTestWorkspaceMember from '../../../harness/factories/addTestWorkspaceMember.ts'
import createTestUser from '../../../harness/factories/createTestUser.ts'
import postTestMessage from '../../../harness/factories/postTestMessage.ts'
import setUpRoomWithMembers from '../../../harness/factories/setUpRoomWithMembers.ts'
import setupTestDatabase from '../../../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

const run = <Result>(action: (trx: Transaction<Database>) => Promise<Result>) =>
  testDatabase.db.transaction().execute(action)

const readConversation = (roomId: string) =>
  testDatabase.db.selectFrom('sync.support_conversation').selectAll().where('room_id', '=', roomId).executeTakeFirst()

const isOnList = async (roomId: string, userId: string) =>
  Boolean(
    await testDatabase.db
      .selectFrom('sync.user_room')
      .select('id')
      .where('room_id', '=', roomId)
      .where('user_id', '=', userId)
      .executeTakeFirst(),
  )

const readUserName = async (userId: string) => {
  const user = await testDatabase.db
    .selectFrom('app.user')
    .select('name')
    .where('id', '=', userId)
    .executeTakeFirstOrThrow()
  return user.name
}

describe('support conversations', () => {
  it('should open one conversation per person, on their list and in the admins inbox only', async () => {
    const { workspace, ownerActor, jane } = await setUpRoomWithMembers(testDatabase.db)

    const room = await run((trx) => openSupportConversation(trx, jane, { workspaceId: workspace.id }))
    const again = await run((trx) => openSupportConversation(trx, jane, { workspaceId: workspace.id }))

    expect(again.id).toBe(room.id)
    expect(await isOnList(room.id, jane.userId)).toBe(true)
    expect(await isOnList(room.id, ownerActor.userId)).toBe(false)
    expect(await readConversation(room.id)).toMatchObject({ user_id: jane.userId, waiting: false })
  })

  it('should refuse a new conversation once the workspace turns it off, for people who join later too', async () => {
    const { organisation, workspace, ownerActor, room, jane, sam } = await setUpRoomWithMembers(testDatabase.db)
    const started = await run((trx) => openSupportConversation(trx, jane, { workspaceId: workspace.id }))

    await run((trx) => setWorkspaceSupport(trx, ownerActor, { workspaceId: workspace.id, enabled: false }))
    const later = await createTestUser(testDatabase.db)
    await run((trx) =>
      joinWorkspace(trx, {
        organisationId: organisation.id,
        workspaceId: workspace.id,
        userId: later.id,
        role: WorkspaceRole.member,
        expiresAt: null,
        roomIds: [],
        addedByUserId: ownerActor.userId,
      }),
    )
    const laterActor = await loadActor(testDatabase.db, later.id)

    expect(laterActor.workspaces.get(workspace.id)?.supportEnabled).toBe(false)
    await expect(run((trx) => openSupportConversation(trx, laterActor, { workspaceId: workspace.id }))).rejects.toThrow(
      ForbiddenError,
    )
    // One already started stays, so the admins can still answer it
    expect(await isOnList(started.id, jane.userId)).toBe(true)
    // And a report still reaches them, opening the reporter's conversation if need be
    const message = await postTestMessage(testDatabase.db, jane, { roomId: room.id, content: 'Something unkind' })
    await run((trx) => reportMessage(trx, sam, { messageId: message.id, note: null }))
    const samConversation = await testDatabase.db
      .selectFrom('app.room')
      .select('id')
      .where('workspace_id', '=', workspace.id)
      .where('support_user_id', '=', sam.userId)
      .executeTakeFirst()
    expect(samConversation).toBeDefined()

    await run((trx) => setWorkspaceSupport(trx, ownerActor, { workspaceId: workspace.id, enabled: true }))
    const reloaded = await loadActor(testDatabase.db, later.id)
    await expect(
      run((trx) => openSupportConversation(trx, reloaded, { workspaceId: workspace.id })),
    ).resolves.toBeDefined()
  })

  it('should mark the person waiting until an admin answers, and keep it off the admin list after', async () => {
    const { workspace, ownerActor, jane } = await setUpRoomWithMembers(testDatabase.db)
    const room = await run((trx) => openSupportConversation(trx, jane, { workspaceId: workspace.id }))

    const janeInRoom = await loadActor(testDatabase.db, jane.userId)
    await postTestMessage(testDatabase.db, janeInRoom, { roomId: room.id, content: 'My login is broken' })
    expect((await readConversation(room.id))?.waiting).toBe(true)

    await postTestMessage(testDatabase.db, ownerActor, { roomId: room.id, content: 'Looking now' })
    expect((await readConversation(room.id))?.waiting).toBe(false)
    expect(await isOnList(room.id, ownerActor.userId)).toBe(false)
  })

  it('should bring a linked account main account in, and count them as the person', async () => {
    const { organisation, workspace, ownerActor, jane } = await setUpRoomWithMembers(testDatabase.db)
    const parent = await addTestWorkspaceMember(testDatabase.db, {
      organisationId: organisation.id,
      workspaceId: workspace.id,
    })
    await run((trx) =>
      linkAccount(trx, ownerActor, { workspaceId: workspace.id, linkedUserId: jane.userId, mainUserId: parent.userId }),
    )
    const room = await run((trx) => openSupportConversation(trx, jane, { workspaceId: workspace.id }))
    const parentActor = await loadActor(testDatabase.db, parent.userId)

    await postTestMessage(testDatabase.db, parentActor, { roomId: room.id, content: 'Jane is off sick' })

    expect(await isOnList(room.id, parent.userId)).toBe(true)
    expect((await readConversation(room.id))?.waiting).toBe(true)
  })

  it('should refuse to add anyone else to a support conversation, by any way into a room', async () => {
    const { organisation, workspace, ownerActor, jane, sam } = await setUpRoomWithMembers(testDatabase.db)
    const room = await run((trx) => openSupportConversation(trx, jane, { workspaceId: workspace.id }))
    const staff = await run((trx) =>
      createLabel(trx, ownerActor, {
        organisationId: organisation.id,
        workspaceId: workspace.id,
        name: 'Staff',
        appliesTo: LabelAppliesTo.people,
        audience: LabelAudience.everyone,
      }),
    )

    await expect(
      run((trx) => addRoomMembers(trx, ownerActor, { roomId: room.id, userIds: [sam.userId] })),
    ).rejects.toThrow(PrivateSupportConversationError)
    // Nobody has the label yet, so only the room's own check stops it
    await expect(
      run((trx) => addRoomPersonLabel(trx, ownerActor, { roomId: room.id, labelId: staff.id })),
    ).rejects.toThrow(PrivateSupportConversationError)
    await expect(
      run((trx) =>
        inviteMember(trx, ownerActor, {
          workspaceId: workspace.id,
          email: 'newcomer@example.com',
          role: WorkspaceRole.member,
          roomIds: [room.id],
        }),
      ),
    ).rejects.toThrow(NotFoundError)
    expect(await isOnList(room.id, sam.userId)).toBe(false)
  })
})

describe('reportMessage', () => {
  it('should put a copy of a member message in the reporter support conversation, not censored again', async () => {
    const { organisation, ownerActor, room, jane, sam } = await setUpRoomWithMembers(testDatabase.db)
    const message = await postTestMessage(testDatabase.db, sam, { roomId: room.id, content: 'you are a darn fool' })
    await run((trx) => setBlockedWords(trx, ownerActor, { organisationId: organisation.id, words: ['darn'] }))

    await run((trx) => reportMessage(trx, jane, { messageId: message.id, note: 'This is unkind' }))

    const forward = await testDatabase.db
      .selectFrom('sync.message_forward')
      .innerJoin('sync.message', 'sync.message.id', 'sync.message_forward.message_id')
      .innerJoin('app.room', 'app.room.id', 'sync.message.room_id')
      .select(['sync.message.content', 'sync.message_forward.original_author_user_id', 'app.room.support_user_id'])
      .where('sync.message_forward.original_message_id', '=', message.id)
      .executeTakeFirstOrThrow()
    expect(forward).toEqual({
      content: 'you are a darn fool',
      original_author_user_id: sam.userId,
      support_user_id: jane.userId,
    })
  })

  it('should keep the report copy when the reported message is deleted', async () => {
    const { room, jane, sam } = await setUpRoomWithMembers(testDatabase.db)
    const message = await postTestMessage(testDatabase.db, sam, { roomId: room.id, content: 'Something unkind' })
    await run((trx) => reportMessage(trx, jane, { messageId: message.id }))

    await run((trx) => deleteMessage(trx, sam, { messageId: message.id }))

    const copy = await testDatabase.db
      .selectFrom('sync.message_forward')
      .innerJoin('sync.message', 'sync.message.id', 'sync.message_forward.message_id')
      .select(['sync.message.content', 'sync.message.deleted_at'])
      .where('sync.message_forward.original_message_id', '=', message.id)
      .executeTakeFirstOrThrow()
    expect(copy).toEqual({ content: 'Something unkind', deleted_at: null })
  })

  it('should send a report about an admin to the owners, never into a conversation the admins read', async () => {
    const { organisation, workspace, ownerActor, room, jane } = await setUpRoomWithMembers(testDatabase.db)
    const message = await postTestMessage(testDatabase.db, ownerActor, {
      roomId: room.id,
      content: 'Detention for all',
    })

    await run((trx) => reportMessage(trx, jane, { messageId: message.id, supportEmail: 'help@example.com' }))

    const reports = await listContentReports(testDatabase.db, ownerActor, { organisationId: organisation.id })
    expect(reports).toMatchObject([
      {
        message_id: message.id,
        reporter_user_id: jane.userId,
        room_name: room.name,
        workspace_name: workspace.name,
        reporter_name: await readUserName(jane.userId),
        reported_name: await readUserName(ownerActor.userId),
      },
    ])
    const support = await testDatabase.db
      .selectFrom('app.room')
      .select('id')
      .where('support_user_id', '=', jane.userId)
      .executeTakeFirst()
    expect(support).toBeUndefined()

    // The only owner is the one reported, so the report goes to the support address
    const emails = await testDatabase.db
      .selectFrom('app.job')
      .select('payload')
      .where('kind', '=', 'send_email')
      .where('payload', '@>', JSON.stringify({ to: 'help@example.com' }))
      .execute()
    expect(emails).toHaveLength(1)
  })

  it('should keep reports from anyone but the owners', async () => {
    const { organisation, jane } = await setUpRoomWithMembers(testDatabase.db)

    await expect(listContentReports(testDatabase.db, jane, { organisationId: organisation.id })).rejects.toThrow(
      ForbiddenError,
    )
  })
})

describe('setSupportPushes', () => {
  const readOff = async (workspaceId: string) => {
    const rows = await testDatabase.db
      .selectFrom('app.support_push_off')
      .select('user_id')
      .where('workspace_id', '=', workspaceId)
      .execute()
    return rows.map((row) => row.user_id)
  }

  it('should turn an admin’s support pushes off and on again, and log each change', async () => {
    const { organisation, workspace, ownerActor } = await setUpRoomWithMembers(testDatabase.db)
    const ali = await addTestWorkspaceMember(testDatabase.db, {
      organisationId: organisation.id,
      workspaceId: workspace.id,
      role: WorkspaceRole.admin,
    })
    const set = (on: boolean) =>
      run((trx) => setSupportPushes(trx, ownerActor, { workspaceId: workspace.id, userId: ali.userId, on }))

    await set(false)
    // Twice changes nothing more
    await set(false)
    expect(await readOff(workspace.id)).toEqual([ali.userId])

    await set(true)
    expect(await readOff(workspace.id)).toEqual([])
    const actions = await testDatabase.db
      .selectFrom('app.audit_event')
      .select('action')
      .where('workspace_id', '=', workspace.id)
      .where('subject_id', '=', ali.userId)
      .orderBy('created_at')
      .execute()
    expect(actions.map((event) => event.action)).toEqual([
      'workspace.support_pushes_off',
      'workspace.support_pushes_off',
      'workspace.support_pushes_on',
    ])
  })

  it('should keep one admin at least on, so nobody writes to the admins unheard', async () => {
    const { organisation, workspace, ownerActor } = await setUpRoomWithMembers(testDatabase.db)
    const ali = await addTestWorkspaceMember(testDatabase.db, {
      organisationId: organisation.id,
      workspaceId: workspace.id,
      role: WorkspaceRole.admin,
    })
    await run((trx) => setSupportPushes(trx, ownerActor, { workspaceId: workspace.id, userId: ali.userId, on: false }))

    await expect(
      run((trx) =>
        setSupportPushes(trx, ownerActor, { workspaceId: workspace.id, userId: ownerActor.userId, on: false }),
      ),
    ).rejects.toThrow(LastSupportAdminError)
    expect(await readOff(workspace.id)).toEqual([ali.userId])
  })

  it('should start an admin who comes back with support pushes on, as a new admin', async () => {
    const { organisation, workspace, ownerActor } = await setUpRoomWithMembers(testDatabase.db)
    const ali = await addTestWorkspaceMember(testDatabase.db, {
      organisationId: organisation.id,
      workspaceId: workspace.id,
      role: WorkspaceRole.admin,
    })
    await run((trx) => setSupportPushes(trx, ownerActor, { workspaceId: workspace.id, userId: ali.userId, on: false }))
    const setRole = (role: WorkspaceRole) =>
      run((trx) => setWorkspaceRole(trx, ownerActor, { workspaceId: workspace.id, userId: ali.userId, role }))

    await setRole(WorkspaceRole.member)
    await setRole(WorkspaceRole.admin)

    expect(await readOff(workspace.id)).toEqual([])
  })

  it('should refuse anyone who can’t change the workspace, and anyone who isn’t its admin', async () => {
    const { workspace, ownerActor, jane } = await setUpRoomWithMembers(testDatabase.db)

    await expect(
      run((trx) => setSupportPushes(trx, jane, { workspaceId: workspace.id, userId: ownerActor.userId, on: false })),
    ).rejects.toThrow(ForbiddenError)
    await expect(
      run((trx) => setSupportPushes(trx, ownerActor, { workspaceId: workspace.id, userId: jane.userId, on: false })),
    ).rejects.toThrow(NotFoundError)
    expect(await readOff(workspace.id)).toEqual([])
  })
})
