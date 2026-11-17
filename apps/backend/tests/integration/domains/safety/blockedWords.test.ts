import { WorkspaceRole } from '@jalwa/shared/roles'
import type { Transaction } from 'kysely'
import { describe, expect, it } from 'vitest'

import type { Database } from '../../../../src/database/types.ts'
import editMessage from '../../../../src/domains/messages/editMessage.ts'
import setBlockedWords from '../../../../src/domains/safety/setBlockedWords.ts'
import ForbiddenError from '../../../../src/errors/ForbiddenError.ts'
import addTestWorkspaceMember from '../../../harness/factories/addTestWorkspaceMember.ts'
import createTestOrganisation from '../../../harness/factories/createTestOrganisation.ts'
import createTestRoom from '../../../harness/factories/createTestRoom.ts'
import postTestMessage from '../../../harness/factories/postTestMessage.ts'
import setupTestDatabase from '../../../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

const run = <T>(action: (trx: Transaction<Database>) => Promise<T>) => testDatabase.db.transaction().execute(action)

const setUp = async () => {
  const { organisation, workspace, ownerActor } = await createTestOrganisation(testDatabase.db)
  const room = await createTestRoom(testDatabase.db, ownerActor, { workspaceId: workspace.id })
  await run((trx) =>
    setBlockedWords(trx, ownerActor, { organisationId: organisation.id, words: ['Rude', 'rude', ' worse '] }),
  )
  return { organisation, workspace, ownerActor, room }
}

describe('setBlockedWords', () => {
  it('should store each word once, normalised', async () => {
    const { organisation } = await setUp()

    const list = await testDatabase.db
      .selectFrom('app.blocked_word_list')
      .select('words')
      .where('organisation_id', '=', organisation.id)
      .executeTakeFirstOrThrow()

    expect(list.words).toEqual(['rude', 'worse'])
  })

  it('should refuse a workspace admin who is not an owner', async () => {
    const { organisation, workspace } = await setUp()
    const admin = await addTestWorkspaceMember(testDatabase.db, {
      organisationId: organisation.id,
      workspaceId: workspace.id,
      role: WorkspaceRole.admin,
    })

    await expect(
      run((trx) => setBlockedWords(trx, admin.actor, { organisationId: organisation.id, words: [] })),
    ).rejects.toThrow(ForbiddenError)
  })
})

describe('censoring messages', () => {
  it('should store the censored text, so the original is nowhere', async () => {
    const { room, ownerActor } = await setUp()

    const message = await postTestMessage(testDatabase.db, ownerActor, { roomId: room.id, content: 'How RUDE of them' })

    expect(message.content).toBe('How **** of them')
  })

  it('should censor an edit, and archive only censored text', async () => {
    const { room, ownerActor } = await setUp()
    const message = await postTestMessage(testDatabase.db, ownerActor, { roomId: room.id, content: 'Rude start' })

    const edited = await run((trx) =>
      editMessage(trx, ownerActor, {
        messageId: message.id,
        content: 'Even worse',
        editedAt: new Date(),
        editBaseAt: null,
      }),
    )

    expect(edited.content).toBe('Even *****')
    const revisions = await testDatabase.db
      .selectFrom('app.message_revision')
      .select('content')
      .where('message_id', '=', message.id)
      .execute()
    expect(revisions).toEqual([{ content: '**** start' }])
  })

  it('should leave other organisations alone', async () => {
    await setUp()
    const other = await createTestOrganisation(testDatabase.db)
    const otherRoom = await createTestRoom(testDatabase.db, other.ownerActor, { workspaceId: other.workspace.id })

    const message = await postTestMessage(testDatabase.db, other.ownerActor, { roomId: otherRoom.id, content: 'rude' })

    expect(message.content).toBe('rude')
  })
})
