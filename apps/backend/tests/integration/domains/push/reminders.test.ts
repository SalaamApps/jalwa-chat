import { PushKind } from '@jalwa/shared/pushes'
import makeKeyedId from '@jalwa/shared/ids/makeKeyedId'
import { DigestFrequency } from '@jalwa/shared/preferences'
import type { Transaction } from 'kysely'
import { describe, expect, it } from 'vitest'

import type { Database } from '../../../../src/database/types.ts'
import saveMessage from '../../../../src/domains/preferences/saveMessage.ts'
import removeRoomMember from '../../../../src/domains/rooms/removeRoomMember.ts'
import setReadCursor, { makeReadCursorId } from '../../../../src/domains/reading/setReadCursor.ts'
import createTodo from '../../../../src/domains/todos/createTodo.ts'
import setWorkspaceQuietHours from '../../../../src/domains/workspaces/setWorkspaceQuietHours.ts'
import type { JobKind } from '../../../../src/jobs/JobKind.ts'
import pushMessageJob from '../../../../src/jobs/kinds/pushMessageJob.ts'
import remindImportantJob from '../../../../src/jobs/kinds/remindImportantJob.ts'
import remindSavedMessageJob from '../../../../src/jobs/kinds/remindSavedMessageJob.ts'
import remindTodoDueJob from '../../../../src/jobs/kinds/remindTodoDueJob.ts'
import sendDigestsJob from '../../../../src/jobs/kinds/sendDigestsJob.ts'
import createRecordingMailer from '../../../harness/createRecordingMailer.ts'
import createRecordingPushSender from '../../../harness/createRecordingPushSender.ts'
import createTestStorage from '../../../harness/createTestStorage.ts'
import addTestDevice from '../../../harness/factories/addTestDevice.ts'
import postTestMessage from '../../../harness/factories/postTestMessage.ts'
import setUpRoomWithMembers from '../../../harness/factories/setUpRoomWithMembers.ts'
import setupTestDatabase from '../../../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

const run = <Result>(action: (trx: Transaction<Database>) => Promise<Result>) =>
  testDatabase.db.transaction().execute(action)

const runJobSending = async (kind: JobKind, payload: unknown) => {
  const { push, sent } = createRecordingPushSender()
  await kind.run({ db: testDatabase.db, mailer: createRecordingMailer(), storage: createTestStorage(), push }, payload)
  return sent
}

const runJob = async (kind: JobKind, payload: unknown) =>
  (await runJobSending(kind, payload)).map((notification) => notification.token)

const findJobs = (kind: string) =>
  testDatabase.db.selectFrom('app.job').select(['payload', 'due_at']).where('kind', '=', kind).execute()

describe('reminders', () => {
  it('should remind whoever has not read an @important message, and add the next round', async () => {
    const { ownerActor, room, jane, sam } = await setUpRoomWithMembers(testDatabase.db)
    await addTestDevice(testDatabase.db, jane.userId)
    const samDevice = await addTestDevice(testDatabase.db, sam.userId)
    const message = await postTestMessage(testDatabase.db, ownerActor, {
      roomId: room.id,
      content: '<!important> Forms due',
    })
    await run((trx) =>
      setReadCursor(trx, jane, {
        id: makeReadCursorId(jane.userId, room.id, null),
        roomId: room.id,
        readSeq: message.seq,
        receivedSeq: message.seq,
      }),
    )
    const [firstRound] = await findJobs('remind_important')
    expect(firstRound?.due_at.getTime()).toBeGreaterThan(Date.now() + 60 * 60 * 1000)

    // Not a reminder the person set, so its notification offers Reply rather than Snooze
    expect(await runJobSending(remindImportantJob, { messageId: message.id, round: 0 })).toMatchObject([
      { token: samDevice.token, kind: PushKind.important },
    ])
    expect((await findJobs('remind_important')).map((job) => job.payload)).toContainEqual({
      messageId: message.id,
      round: 1,
    })
  })

  it('should remind people who have not answered a task a day before it is due', async () => {
    const { ownerActor, room, jane, sam } = await setUpRoomWithMembers(testDatabase.db)
    const janeDevice = await addTestDevice(testDatabase.db, jane.userId)
    await addTestDevice(testDatabase.db, sam.userId)
    const message = await postTestMessage(testDatabase.db, ownerActor, { roomId: room.id, content: 'Bring a form' })
    const todoId = crypto.randomUUID()
    await run((trx) =>
      createTodo(trx, ownerActor, {
        id: todoId,
        messageId: message.id,
        dueAt: new Date(Date.now() + 2 * 60 * 60 * 1000),
      }),
    )
    await testDatabase.db
      .insertInto('sync.todo_response')
      .values({
        id: makeKeyedId('todo_response', todoId, sam.userId),
        todo_id: todoId,
        room_id: room.id,
        workspace_id: message.workspace_id,
        week: message.week,
        thread_user_id: sam.userId,
        todo_sender_id: ownerActor.userId,
        responded_by_user_id: sam.userId,
        submitted_at: new Date(),
      })
      .execute()

    expect((await findJobs('remind_todo_due')).map((job) => job.payload)).toEqual([{ todoId }])
    expect(await runJob(remindTodoDueJob, { todoId })).toEqual([janeDevice.token])
  })

  it('should remind people every 12 hours once a task is overdue, for a week', async () => {
    const { ownerActor, room, jane } = await setUpRoomWithMembers(testDatabase.db)
    const janeDevice = await addTestDevice(testDatabase.db, jane.userId)
    const message = await postTestMessage(testDatabase.db, ownerActor, { roomId: room.id, content: 'Bring a form' })
    const todoId = crypto.randomUUID()
    const dueAt = new Date(Date.now() + 2 * 60 * 60 * 1000)
    await run((trx) => createTodo(trx, ownerActor, { id: todoId, messageId: message.id, dueAt }))
    const setDueAt = (due: Date) =>
      testDatabase.db.updateTable('sync.todo').set({ due_at: due }).where('id', '=', todoId).execute()
    const nextDueAt = async () =>
      (
        await testDatabase.db
          .selectFrom('app.job')
          .select('due_at')
          .where('key', '=', `remind_todo_due:${todoId}`)
          .executeTakeFirst()
      )?.due_at
    // As the worker does, which takes the job before running it, so the run's next reminder is a row of its own
    const takeJob = () => testDatabase.db.deleteFrom('app.job').where('key', '=', `remind_todo_due:${todoId}`).execute()

    // Before it is due, the next reminder is 12 hours after it
    await takeJob()
    await runJob(remindTodoDueJob, { todoId })
    expect((await nextDueAt())?.getTime()).toBe(dueAt.getTime() + 12 * 60 * 60 * 1000)

    await setDueAt(new Date(Date.now() - 60 * 60 * 1000))
    await takeJob()
    expect(await runJobSending(remindTodoDueJob, { todoId })).toMatchObject([
      { token: janeDevice.token, kind: PushKind.overdue },
    ])
    expect((await nextDueAt())?.getTime()).toBeGreaterThan(Date.now() + 11 * 60 * 60 * 1000)

    await setDueAt(new Date(Date.now() - 8 * 24 * 60 * 60 * 1000))
    expect(await runJob(remindTodoDueJob, { todoId })).toEqual([])
  })

  it('should remind someone of a saved message at the time they chose, and wait for one moved later', async () => {
    const { room, jane, sam } = await setUpRoomWithMembers(testDatabase.db)
    const janeDevice = await addTestDevice(testDatabase.db, jane.userId)
    const message = await postTestMessage(testDatabase.db, sam, { roomId: room.id, content: 'Pick up at 3' })
    const savedId = makeKeyedId('saved_message', jane.userId, message.id)
    const save = (remindAt: Date) =>
      run((trx) => saveMessage(trx, jane, { id: savedId, messageId: message.id, remindAt, savedAt: new Date() }))

    await save(new Date(Date.now() + 60 * 60 * 1000))
    expect(await runJob(remindSavedMessageJob, { savedMessageId: savedId })).toEqual([])

    await save(new Date(Date.now() - 1000))
    expect(await runJobSending(remindSavedMessageJob, { savedMessageId: savedId })).toMatchObject([
      { token: janeDevice.token, kind: PushKind.reminder },
    ])
  })

  it('should not send a reminder marked done, and send it once it is undone', async () => {
    const { room, jane, sam } = await setUpRoomWithMembers(testDatabase.db)
    const janeDevice = await addTestDevice(testDatabase.db, jane.userId)
    const message = await postTestMessage(testDatabase.db, sam, { roomId: room.id, content: 'Pick up at 3' })
    const savedId = makeKeyedId('saved_message', jane.userId, message.id)
    const remindAt = new Date(Date.now() - 1000)
    const save = (completedAt?: Date | null) =>
      run((trx) =>
        saveMessage(trx, jane, { id: savedId, messageId: message.id, remindAt, completedAt, savedAt: new Date() }),
      )

    await save()
    // As if the reminder ran, so a repeat of it must not queue it again
    await testDatabase.db.deleteFrom('app.job').where('kind', '=', 'remind_saved_message').execute()
    await save()
    expect(await findJobs('remind_saved_message')).toEqual([])

    await save(new Date())
    const saved = await testDatabase.db
      .selectFrom('sync.saved_message')
      .select(['remind_at', 'completed_at'])
      .where('id', '=', savedId)
      .executeTakeFirstOrThrow()
    expect(saved.remind_at).toEqual(remindAt)
    expect(saved.completed_at).not.toBeNull()
    expect(await runJob(remindSavedMessageJob, { savedMessageId: savedId })).toEqual([])
    // As if the first reminder ran, so undoing must queue it again
    await testDatabase.db.deleteFrom('app.job').where('kind', '=', 'remind_saved_message').execute()

    await save(null)
    expect(await findJobs('remind_saved_message')).toHaveLength(1)
    expect(await runJob(remindSavedMessageJob, { savedMessageId: savedId })).toEqual([janeDevice.token])
  })

  it('should not remind someone of a saved message in a room they were removed from since', async () => {
    const { ownerActor, room, jane, sam } = await setUpRoomWithMembers(testDatabase.db)
    await addTestDevice(testDatabase.db, jane.userId)
    const message = await postTestMessage(testDatabase.db, sam, { roomId: room.id, content: 'Secret plans' })
    const savedId = makeKeyedId('saved_message', jane.userId, message.id)
    await run((trx) =>
      saveMessage(trx, jane, {
        id: savedId,
        messageId: message.id,
        remindAt: new Date(Date.now() - 1000),
        savedAt: new Date(),
      }),
    )

    await run((trx) => removeRoomMember(trx, ownerActor, { roomId: room.id, userId: jane.userId }))

    expect(await runJob(remindSavedMessageJob, { savedMessageId: savedId })).toEqual([])
  })
})

describe('quiet hours of a workspace', () => {
  it('should hold back pushes in quiet hours of the workspace, except @important', async () => {
    const { ownerActor, workspace, room, jane } = await setUpRoomWithMembers(testDatabase.db)
    const janeDevice = await addTestDevice(testDatabase.db, jane.userId)
    await run((trx) =>
      setWorkspaceQuietHours(trx, ownerActor, { workspaceId: workspace.id, start: '00:00', end: '23:59' }),
    )

    const plain = await postTestMessage(testDatabase.db, ownerActor, { roomId: room.id, content: 'Plain' })
    const important = await postTestMessage(testDatabase.db, ownerActor, {
      roomId: room.id,
      content: '<!important> Closed today',
    })

    expect(await runJob(pushMessageJob, { messageId: plain.id })).toEqual([])
    expect(await runJob(pushMessageJob, { messageId: important.id })).toEqual([janeDevice.token])
  })
})

describe('the digest', () => {
  it('should email unread messages by room at 08:00 in their time zone, once a day', async () => {
    const { ownerActor, room, jane } = await setUpRoomWithMembers(testDatabase.db)
    const eightNow = Intl.supportedValuesOf('timeZone').find(
      (timeZone) =>
        new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', hourCycle: 'h23' }).format(new Date()) === '08',
    )
    await addTestDevice(testDatabase.db, jane.userId, { timeZone: eightNow ?? 'UTC' })
    await testDatabase.db
      .insertInto('sync.user_preference')
      .values({ id: crypto.randomUUID(), user_id: jane.userId, digest: DigestFrequency.daily, updated_at: new Date() })
      .execute()
    await postTestMessage(testDatabase.db, ownerActor, { roomId: room.id, content: 'One' })
    await postTestMessage(testDatabase.db, ownerActor, { roomId: room.id, content: 'Two' })
    const readEmails = async () =>
      (await findJobs('send_email')).flatMap((job) => {
        const payload = job.payload as { to: string; subject: string; text: string }
        return payload.subject.includes('unread') ? [payload] : []
      })

    await runJob(sendDigestsJob, {})
    await runJob(sendDigestsJob, {})

    const emails = await readEmails()
    expect(emails).toHaveLength(1)
    expect(emails[0]?.subject).toBe('You have 2 unread messages on Jalwa')
    expect(emails[0]?.text).toContain(`- ${room.name}: 2 unread`)
  })

  it('should email a managed account at the address it added for the digest', async () => {
    const { ownerActor, room, jane } = await setUpRoomWithMembers(testDatabase.db)
    const eightNow = Intl.supportedValuesOf('timeZone').find(
      (timeZone) =>
        new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', hourCycle: 'h23' }).format(new Date()) === '08',
    )
    await addTestDevice(testDatabase.db, jane.userId, { timeZone: eightNow ?? 'UTC' })
    await testDatabase.db
      .updateTable('app.user')
      .set({ email: null, digest_email: 'janes-mum@example.com' })
      .where('id', '=', jane.userId)
      .execute()
    await testDatabase.db
      .insertInto('sync.user_preference')
      .values({ id: crypto.randomUUID(), user_id: jane.userId, digest: DigestFrequency.daily, updated_at: new Date() })
      .execute()
    await postTestMessage(testDatabase.db, ownerActor, { roomId: room.id, content: 'One' })

    await runJob(sendDigestsJob, {})

    const emails = (await findJobs('send_email')).flatMap((job) => {
      const payload = job.payload as { to: string; subject: string }
      return payload.subject.includes('unread') ? [payload.to] : []
    })
    // Other tests' digests stay in the queue
    expect(emails).toContain('janes-mum@example.com')
  })
})
