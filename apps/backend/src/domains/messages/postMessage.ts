import type { Actor } from '@jalwa/shared/permissions/Actor'
import makeKeyedId from '@jalwa/shared/ids/makeKeyedId'
import { findMentions, neutraliseGroupMentions } from '@jalwa/shared/mentions'
import can, { type CanOptions } from '@jalwa/shared/permissions/can'
import canReadPeriod from '@jalwa/shared/permissions/canReadPeriod'
import { RoomKind, RoomMemberSource } from '@jalwa/shared/rooms'
import type { Transaction } from 'kysely'

import type { Database, Message, Room } from '../../database/types.ts'
import IdConflictError from '../../errors/IdConflictError.ts'
import InvalidThreadError from '../../errors/InvalidThreadError.ts'
import ParentMissingError from '../../errors/ParentMissingError.ts'
import enqueue from '../../jobs/enqueue.ts'
import pushMessageJob from '../../jobs/kinds/pushMessageJob.ts'
import remindImportantJob, { IMPORTANT_REMINDER_AFTER_MS } from '../../jobs/kinds/remindImportantJob.ts'
import loadActor from '../../permissions/loadActor.ts'
import projectRoomSummary from '../projections/projectRoomSummary.ts'
import recordMentions from '../mentions/recordMentions.ts'
import findRoomTargetOrFail from '../rooms/findRoomTargetOrFail.ts'
import grantRoomAccess from '../rooms/grantRoomAccess.ts'
import lockRoom from '../rooms/lockRoom.ts'
import assertCanPost from './assertCanPost.ts'
import censorText from '../safety/censorText.ts'
import loadBlockedWords from '../safety/loadBlockedWords.ts'
import projectSupportConversation from '../support/projectSupportConversation.ts'
import assertCanReplyInThread from '../todos/assertCanReplyInThread.ts'
import actsForPerson from '../todos/actsForPerson.ts'
import setTodoResponse from '../todos/setTodoResponse.ts'
import capClientTime from './capClientTime.ts'
import findMessagePeriodId from './findMessagePeriodId.ts'
import getWeek from './getWeek.ts'
import takeNextSeq from './takeNextSeq.ts'

export type PostMessage = {
  id: string
  roomId: string
  content: string
  replyToMessageId?: string | null
  threadId?: string | null
  // In a task's thread, whose private thread the reply is in
  threadUserId?: string | null
  clientCreatedAt: Date
  // Off only for a report, which shows admins what the message said even if a word was blocked since
  censor?: boolean
  // Off for copies, such as forwards and reports, which notify nobody
  mentions?: boolean
}

/**
 * Posts a message with the id the device made. The backend takes the room's next seq under the room's lock and sets
 * the week and the time it received the message. Posting the same message twice posts it once: the second time finds
 * the author's own row and returns it.
 *
 * An admin who posts in a room they have not joined is added to it first, with the source `posted`.
 *
 * A message lands in the history period current when it was written. A thread reply lands in its root's, so it never
 * reaches someone who cannot see the root.
 *
 * Mentions are recorded for pushes and reminders. `<!all>` and `<!important>` from someone who may not use them, or
 * in a copy, become plain text.
 *
 * Every reply in a task's thread is private to one person the task asks, and must name them. It may be written by that
 * person, their main account, the sender or an admin. Any other message names nobody. A reply from the person or their
 * main account hands in a task that needs it, which marks it done.
 */
const HOUR_MS = 60 * 60 * 1000

const postMessage = async (
  trx: Transaction<Database>,
  actor: Actor,
  {
    id,
    roomId,
    content,
    replyToMessageId = null,
    threadId = null,
    threadUserId = null,
    clientCreatedAt,
    censor = true,
    mentions = true,
  }: PostMessage,
  options: CanOptions = {},
): Promise<Message> => {
  const findReplay = async () => {
    const existing = await trx.selectFrom('sync.message').selectAll().where('id', '=', id).executeTakeFirst()
    if (!existing) return null
    if (existing.author_user_id === actor.userId && existing.room_id === roomId) return existing
    throw new IdConflictError()
  }

  const replay = await findReplay()
  if (replay) return replay

  const { room: unlockedRoom, target } = await findRoomTargetOrFail(trx, roomId)
  const todo = threadId
    ? await trx
        .selectFrom('sync.todo')
        .select(['id', 'sender_user_id', 'needs_hand_in'])
        .where('message_id', '=', threadId)
        .executeTakeFirst()
    : undefined
  if (todo ? !threadUserId : threadUserId) throw new InvalidThreadError()
  const thread = todo && threadUserId ? { threadUserId, todoSenderId: todo.sender_user_id } : null

  const assertCanWrite = async (currentActor: Actor, currentRoom: Room) => {
    if (!thread || !todo) {
      assertCanPost(currentActor, currentRoom, target, options)
      return
    }

    const recipient = await trx
      .selectFrom('sync.todo_recipient')
      .select('id')
      .where('todo_id', '=', todo.id)
      .where('user_id', '=', thread.threadUserId)
      .executeTakeFirst()
    if (!recipient) throw new InvalidThreadError()

    await assertCanReplyInThread(trx, currentActor, target, thread, options)
  }
  await assertCanWrite(actor, unlockedRoom)

  // Granting takes the members' locks before the room's, so it comes before this transaction locks the room itself
  if (!actor.rooms.has(roomId)) {
    await grantRoomAccess(trx, {
      roomId,
      userIds: [actor.userId],
      source: RoomMemberSource.posted,
      grantedByUserId: actor.userId,
    })
  }

  const room = await lockRoom(trx, roomId)

  // A replay sent while the first attempt was still writing finds its row once the first attempt lets go of the lock
  const lateReplay = await findReplay()
  if (lateReplay) return lateReplay

  // Who is in the room may have changed while this waited for the lock, so the check runs again on what is true now
  const currentActor = await loadActor(trx, actor.userId)
  await assertCanWrite(currentActor, room)

  if (replyToMessageId) {
    const parent = await trx
      .selectFrom('sync.message')
      .select('room_period_id')
      .where('id', '=', replyToMessageId)
      .where('room_id', '=', roomId)
      .executeTakeFirst()
    if (!parent || !canReadPeriod(currentActor, roomId, parent.room_period_id)) throw new ParentMissingError()
  }

  const root = threadId
    ? await trx
        .selectFrom('sync.message')
        .select('room_period_id')
        .where('id', '=', threadId)
        .where('room_id', '=', roomId)
        .where('thread_id', 'is', null)
        .executeTakeFirst()
    : null
  if (threadId && (!root || !canReadPeriod(currentActor, roomId, root.room_period_id))) {
    throw new ParentMissingError()
  }

  // The original text is never stored, so the censored text is what the archive and every device get
  const censoredContent = censor ? censorText(content, await loadBlockedWords(trx, room.organisation_id)) : content
  const finalContent =
    mentions && can(currentActor, 'message.mention_all', target, options)
      ? censoredContent
      : neutraliseGroupMentions(censoredContent)
  const receivedAt = new Date()
  const writtenAt = capClientTime(clientCreatedAt, receivedAt)
  const roomPeriodId = root
    ? root.room_period_id
    : await findMessagePeriodId(trx, room, { authorUserId: actor.userId, writtenAt })
  const seq = await takeNextSeq(trx, roomId)

  const message = await trx
    .insertInto('sync.message')
    .values({
      id,
      room_id: roomId,
      workspace_id: room.workspace_id,
      room_period_id: roomPeriodId,
      thread_user_id: thread?.threadUserId ?? null,
      todo_sender_id: thread?.todoSenderId ?? null,
      seq,
      week: getWeek(receivedAt),
      author_user_id: actor.userId,
      content: finalContent,
      reply_to_message_id: replyToMessageId,
      thread_id: threadId,
      client_created_at: writtenAt,
      created_at: receivedAt,
      expires_at: room.auto_delete_hours ? new Date(receivedAt.getTime() + room.auto_delete_hours * HOUR_MS) : null,
    })
    .returningAll()
    .executeTakeFirstOrThrow()

  if (todo?.needs_hand_in && thread) {
    // Read under its lock, so a task closed meanwhile lets the reply post without handing it in
    const isOpen = await trx
      .selectFrom('sync.todo')
      .select('id')
      .where('id', '=', todo.id)
      .where('closed_at', 'is', null)
      .forUpdate()
      .executeTakeFirst()
    const actsForThem =
      isOpen &&
      (await actsForPerson(trx, actor.userId, { userId: thread.threadUserId, workspaceId: room.workspace_id }))
    if (actsForThem) {
      const response = { todoId: todo.id, threadUserId: thread.threadUserId, submittedAt: writtenAt }
      await setTodoResponse(
        trx,
        currentActor,
        { id: makeKeyedId('todo_response', todo.id, thread.threadUserId), ...response },
        options,
      )
    }
  }

  const found = findMentions(finalContent)
  if (mentions) await recordMentions(trx, message, found)
  await enqueue(trx, pushMessageJob, { messageId: message.id })
  if (mentions && found.important) {
    const [firstAfterMs = 0] = IMPORTANT_REMINDER_AFTER_MS
    await enqueue(
      trx,
      remindImportantJob,
      { messageId: message.id, round: 0 },
      { dueAt: new Date(receivedAt.getTime() + firstAfterMs) },
    )
  }
  if (room.kind === RoomKind.support) await projectSupportConversation(trx, room)
  if (!threadId) await projectRoomSummary(trx, roomId)

  return message
}

export default postMessage
