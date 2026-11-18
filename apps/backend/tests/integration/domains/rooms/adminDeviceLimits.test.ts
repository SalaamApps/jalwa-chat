import { WorkspaceRole } from '@jalwa/shared/roles'
import { sql, type Transaction } from 'kysely'
import { describe, expect, it } from 'vitest'

import type { Database } from '../../../../src/database/types.ts'
import deleteMessage from '../../../../src/domains/messages/deleteMessage.ts'
import editMessage from '../../../../src/domains/messages/editMessage.ts'
import openRoom from '../../../../src/domains/rooms/openRoom.ts'
import setAdminsHoldAll from '../../../../src/domains/workspaces/setAdminsHoldAll.ts'
import ForbiddenError from '../../../../src/errors/ForbiddenError.ts'
import expireRoomOpensJob from '../../../../src/jobs/kinds/expireRoomOpensJob.ts'
import loadActor from '../../../../src/permissions/loadActor.ts'
import createRecordingMailer from '../../../harness/createRecordingMailer.ts'
import createRecordingPushSender from '../../../harness/createRecordingPushSender.ts'
import createTestStorage from '../../../harness/createTestStorage.ts'
import addTestWorkspaceMember from '../../../harness/factories/addTestWorkspaceMember.ts'
import createTestRoom from '../../../harness/factories/createTestRoom.ts'
import postTestMessage from '../../../harness/factories/postTestMessage.ts'
import setUpRoomWithMembers from '../../../harness/factories/setUpRoomWithMembers.ts'
import setupTestDatabase from '../../../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

const run = <Result>(action: (trx: Transaction<Database>) => Promise<Result>) =>
  testDatabase.db.transaction().execute(action)

const readerRoomIds = async (userId: string) =>
  (await testDatabase.db.selectFrom('sync.room_reader').select('room_id').where('user_id', '=', userId).execute()).map(
    (row) => row.room_id,
  )

describe('limiting what admins hold', () => {
  it('should give admins their joined rooms, summaries of all, and rooms they open until 14 days pass', async () => {
    const { organisation, workspace, ownerActor, room, jane } = await setUpRoomWithMembers(testDatabase.db)
    const adaMember = await addTestWorkspaceMember(testDatabase.db, {
      organisationId: organisation.id,
      workspaceId: workspace.id,
      role: WorkspaceRole.admin,
    })
    const joined = await createTestRoom(testDatabase.db, ownerActor, {
      workspaceId: workspace.id,
      name: 'Staff',
      memberUserIds: [adaMember.userId],
    })
    const message = await postTestMessage(testDatabase.db, jane, { roomId: room.id, content: 'Before' })

    await run((trx) => setAdminsHoldAll(trx, ownerActor, { workspaceId: workspace.id, holdAll: false }))
    const ada = await loadActor(testDatabase.db, adaMember.userId)

    expect(await readerRoomIds(ada.userId)).toEqual([joined.id])
    const summary = () =>
      testDatabase.db
        .selectFrom('sync.room_summary')
        .select(['last_message_id', 'last_content'])
        .where('room_id', '=', room.id)
        .executeTakeFirst()
    expect(await summary()).toEqual({ last_message_id: message.id, last_content: 'Before' })
    const later = await postTestMessage(testDatabase.db, jane, { roomId: room.id, content: 'After' })
    expect(await summary()).toEqual({ last_message_id: later.id, last_content: 'After' })
    await run((trx) =>
      editMessage(trx, jane, { messageId: message.id, content: 'Old, edited', editedAt: new Date(), editBaseAt: null }),
    )
    expect(await summary()).toEqual({ last_message_id: later.id, last_content: 'After' })
    await run((trx) => deleteMessage(trx, jane, { messageId: later.id }))
    expect(await summary()).toEqual({ last_message_id: later.id, last_content: '' })

    await run((trx) => openRoom(trx, ada, { roomId: room.id }))
    expect((await readerRoomIds(ada.userId)).toSorted()).toEqual([joined.id, room.id].toSorted())
    await expect(run((trx) => openRoom(trx, jane, { roomId: joined.id }))).rejects.toBeInstanceOf(ForbiddenError)

    await sql`UPDATE app.room_opened SET last_opened_at = now() - interval '15 days'`.execute(testDatabase.db)
    await expireRoomOpensJob.run(
      {
        db: testDatabase.db,
        mailer: createRecordingMailer(),
        storage: createTestStorage(),
        push: createRecordingPushSender().push,
      },
      {},
    )
    expect(await readerRoomIds(ada.userId)).toEqual([joined.id])

    await run((trx) => setAdminsHoldAll(trx, ownerActor, { workspaceId: workspace.id, holdAll: true }))
    expect(await readerRoomIds(ada.userId)).toEqual([])
    expect(await summary()).toBeUndefined()
  })
})
