import { PushKind } from '@jalwa/shared/pushes'
import { RoomPostPermission } from '@jalwa/shared/rooms'
import { describe, expect, it } from 'vitest'

import nudgeAboutMessage from '../../../../src/domains/nudges/nudgeAboutMessage.ts'
import setReadCursor, { makeReadCursorId } from '../../../../src/domains/reading/setReadCursor.ts'
import ForbiddenError from '../../../../src/errors/ForbiddenError.ts'
import NotFoundError from '../../../../src/errors/NotFoundError.ts'
import TooManyRequestsError from '../../../../src/errors/TooManyRequestsError.ts'
import nudgeJob from '../../../../src/jobs/kinds/nudgeJob.ts'
import createRecordingMailer from '../../../harness/createRecordingMailer.ts'
import createRecordingPushSender from '../../../harness/createRecordingPushSender.ts'
import createTestStorage from '../../../harness/createTestStorage.ts'
import addTestDevice from '../../../harness/factories/addTestDevice.ts'
import postTestMessage from '../../../harness/factories/postTestMessage.ts'
import setUpRoomWithMembers from '../../../harness/factories/setUpRoomWithMembers.ts'
import setupTestDatabase from '../../../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

describe('nudgeAboutMessage', () => {
  it('should push a nudge to the person once in a while, and log it', async () => {
    const { ownerActor, room, jane } = await setUpRoomWithMembers(testDatabase.db)
    const janeDevice = await addTestDevice(testDatabase.db, jane.userId)
    const message = await postTestMessage(testDatabase.db, ownerActor, { roomId: room.id, content: 'Forms please' })

    await nudgeAboutMessage(testDatabase.db, ownerActor, { messageId: message.id, userId: jane.userId })

    const jobs = await testDatabase.db.selectFrom('app.job').select('payload').where('kind', '=', 'nudge').execute()
    expect(jobs.map((job) => job.payload)).toEqual([{ messageId: message.id, userId: jane.userId }])
    const { push, sent } = createRecordingPushSender()
    await nudgeJob.run(
      { db: testDatabase.db, mailer: createRecordingMailer(), storage: createTestStorage(), push },
      { messageId: message.id, userId: jane.userId },
    )
    expect(sent).toMatchObject([{ token: janeDevice.token, kind: PushKind.nudge, messageId: message.id }])
    const audit = await testDatabase.db
      .selectFrom('app.audit_event')
      .select(['action', 'actor_user_id'])
      .where('subject_id', '=', jane.userId)
      .where('action', '=', 'message.nudge')
      .execute()
    expect(audit).toEqual([{ action: 'message.nudge', actor_user_id: ownerActor.userId }])

    await expect(
      nudgeAboutMessage(testDatabase.db, ownerActor, { messageId: message.id, userId: jane.userId }),
    ).rejects.toThrow(TooManyRequestsError)
  })

  it('should refuse a nudge about someone else’s message, to oneself, or to someone outside the room', async () => {
    const { ownerActor, room, jane, sam } = await setUpRoomWithMembers(testDatabase.db)
    const other = await setUpRoomWithMembers(testDatabase.db)
    const message = await postTestMessage(testDatabase.db, ownerActor, { roomId: room.id, content: 'Forms please' })

    await expect(
      nudgeAboutMessage(testDatabase.db, jane, { messageId: message.id, userId: sam.userId }),
    ).rejects.toThrow(NotFoundError)
    await expect(
      nudgeAboutMessage(testDatabase.db, ownerActor, { messageId: message.id, userId: ownerActor.userId }),
    ).rejects.toThrow(NotFoundError)
    await expect(
      nudgeAboutMessage(testDatabase.db, ownerActor, { messageId: message.id, userId: other.jane.userId }),
    ).rejects.toThrow(NotFoundError)
  })

  it('should refuse someone who hid the author or read the message, and send nothing if that changes after asking', async () => {
    const { ownerActor, room, jane, sam } = await setUpRoomWithMembers(testDatabase.db)
    await addTestDevice(testDatabase.db, jane.userId)
    const message = await postTestMessage(testDatabase.db, ownerActor, { roomId: room.id, content: 'Forms please' })
    await testDatabase.db
      .insertInto('sync.hidden_person')
      .values({ id: crypto.randomUUID(), user_id: jane.userId, hidden_user_id: ownerActor.userId })
      .execute()
    await testDatabase.db.transaction().execute((trx) =>
      setReadCursor(trx, sam, {
        id: makeReadCursorId(sam.userId, room.id, null),
        roomId: room.id,
        readSeq: message.seq,
        receivedSeq: message.seq,
      }),
    )

    for (const userId of [jane.userId, sam.userId]) {
      await expect(nudgeAboutMessage(testDatabase.db, ownerActor, { messageId: message.id, userId })).rejects.toThrow(
        NotFoundError,
      )
    }

    // Shown again, asked for, then read before the push goes
    await testDatabase.db.deleteFrom('sync.hidden_person').where('user_id', '=', jane.userId).execute()
    await nudgeAboutMessage(testDatabase.db, ownerActor, { messageId: message.id, userId: jane.userId })
    await testDatabase.db.transaction().execute((trx) =>
      setReadCursor(trx, jane, {
        id: makeReadCursorId(jane.userId, room.id, null),
        roomId: room.id,
        readSeq: message.seq,
        receivedSeq: message.seq,
      }),
    )
    const { push, sent } = createRecordingPushSender()
    await nudgeJob.run(
      { db: testDatabase.db, mailer: createRecordingMailer(), storage: createTestStorage(), push },
      { messageId: message.id, userId: jane.userId },
    )
    expect(sent).toEqual([])
  })

  it('should refuse a member who can’t post in a broadcast room, without using up their nudges', async () => {
    const { room, jane, sam } = await setUpRoomWithMembers(testDatabase.db)
    const message = await postTestMessage(testDatabase.db, jane, { roomId: room.id, content: 'Can I come?' })
    await testDatabase.db
      .updateTable('app.room')
      .set({ post_permission: RoomPostPermission.admins })
      .where('id', '=', room.id)
      .execute()

    await expect(
      nudgeAboutMessage(testDatabase.db, jane, { messageId: message.id, userId: sam.userId }),
    ).rejects.toThrow(ForbiddenError)
    const counted = await testDatabase.db
      .selectFrom('app.rate_limit')
      .select('key')
      .where('key', 'like', `nudge:%${jane.userId}%`)
      .execute()
    expect(counted).toEqual([])
  })
})
