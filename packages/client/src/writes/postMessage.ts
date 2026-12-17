import makeKeyedId from '@jalwa/shared/ids/makeKeyedId'
import type { AttachmentKind } from '@jalwa/shared/messages'
import type { TodoReviewVerdict } from '@jalwa/shared/todos'
import type { Kysely, Transaction } from 'kysely'
import { v4 as uuidv4 } from 'uuid'

import type { Database } from '../schema.ts'
import { isAnswered, taskStateOf } from '../taskState.ts'
import upsert from './_upsert.ts'

type PostMessage = {
  roomId: string
  workspaceId: string
  userId: string
  content: string
  replyToMessageId?: string | null
  threadId?: string | null
  // In a task's thread, whose private thread it is
  threadUserId?: string | null
  // Files in the order they show. Their bytes may still be on their way to storage, as the backend waits for them.
  attachments?: {
    storedFileId: string
    kind: AttachmentKind
    name: string
    contentType: string
    sizeBytes: number
    width?: number | null
    height?: number | null
    durationMs?: number | null
    thumbhash?: string | null
    // A voice note's peaks, each 0 to 255
    waveform?: number[] | null
  }[]
  poll?: {
    question: string
    options: string[]
    allowsMultiple: boolean
    closesAt: string | null
    // People asked to vote: none chosen asks everyone in the room. Null asks nobody
    askedUserIds?: string[] | null
  }
  task?: { chosenUserIds: string[]; dueAt: string | null; needsHandIn: boolean }
  event?: {
    title: string
    location: string | null
    startsAt: string
    endsAt: string | null
    reminderMinutes: number[]
    remindsEveryone: boolean
  }
}

/**
 * Writes a message on the device, with its files, poll, task or event in the same local transaction, so the upload applies
 * them together. Work sent in a private thread of a task to hand in hands it in. Returns the message's id.
 */
const postMessage = async (db: Kysely<Database>, message: PostMessage) => {
  const messageId = uuidv4()
  const ids = { room_id: message.roomId, workspace_id: message.workspaceId }
  const sentAt = new Date().toISOString()

  await db.transaction().execute(async (trx) => {
    await trx
      .insertInto('message')
      .values({
        id: messageId,
        ...ids,
        author_user_id: message.userId,
        content: message.content,
        reply_to_message_id: message.replyToMessageId ?? null,
        thread_id: message.threadId ?? null,
        thread_user_id: message.threadUserId ?? null,
        client_created_at: sentAt,
      })
      .execute()

    for (const [position, attachment] of (message.attachments ?? []).entries()) {
      await trx
        .insertInto('attachment')
        .values({
          id: uuidv4(),
          message_id: messageId,
          ...ids,
          stored_file_id: attachment.storedFileId,
          position,
          kind: attachment.kind,
          name: attachment.name,
          content_type: attachment.contentType,
          size_bytes: attachment.sizeBytes,
          width: attachment.width ?? null,
          height: attachment.height ?? null,
          duration_ms: attachment.durationMs ?? null,
          thumbhash: attachment.thumbhash ?? null,
          waveform: attachment.waveform?.length ? JSON.stringify(attachment.waveform) : null,
        })
        .execute()
    }

    if (message.poll) {
      const { question, options, allowsMultiple, closesAt, askedUserIds = null } = message.poll
      await trx
        .insertInto('poll')
        .values({
          id: uuidv4(),
          message_id: messageId,
          ...ids,
          question,
          options: JSON.stringify(options.map((text, index) => ({ id: String(index + 1), text }))),
          allows_multiple: allowsMultiple ? 1 : 0,
          closes_at: closesAt,
          asks_votes: askedUserIds ? 1 : 0,
          chosen_user_ids: askedUserIds && askedUserIds.length > 0 ? JSON.stringify(askedUserIds) : null,
        })
        .execute()
    }

    if (message.event) {
      const { title, location, startsAt, endsAt, reminderMinutes, remindsEveryone } = message.event
      await trx
        .insertInto('calendar_event')
        .values({
          id: uuidv4(),
          message_id: messageId,
          ...ids,
          author_user_id: message.userId,
          title,
          location,
          starts_at: startsAt,
          ends_at: endsAt,
          reminder_minutes: JSON.stringify(reminderMinutes),
          reminds_everyone: remindsEveryone ? 1 : 0,
        })
        .execute()
    }

    if (message.task) {
      const { chosenUserIds, dueAt, needsHandIn } = message.task
      await trx
        .insertInto('todo')
        .values({
          id: uuidv4(),
          message_id: messageId,
          ...ids,
          sender_user_id: message.userId,
          // None chosen asks everyone in the room
          chosen_user_ids: chosenUserIds.length > 0 ? JSON.stringify(chosenUserIds) : null,
          due_at: dueAt,
          needs_hand_in: needsHandIn ? 1 : 0,
        })
        .execute()
    }
  })

  // Its own transaction, so a hand-in the backend refuses, such as on a task closed meanwhile, never takes the work
  // with it: the upload applies each local transaction whole, in order
  const { threadId, threadUserId } = message
  if (threadId && threadUserId) {
    await db.transaction().execute((trx) => handInWith(trx, { threadId, threadUserId, userId: message.userId, sentAt }))
  }

  return messageId
}

export default postMessage

/**
 * Hands in a task with the work just sent in its person's private thread, by them or the main account that looks after
 * them, so Send is the hand-in. It is written after the message, so the backend sees the work it checks for
 * (`not_handed_in`); keep in step with that check in the backend's `setTodoResponse`. An answer already handed in or approved stays as it is; one sent back is handed in again.
 */
const handInWith = async (
  trx: Transaction<Database>,
  {
    threadId,
    threadUserId,
    userId,
    sentAt,
  }: { threadId: string; threadUserId: string; userId: string; sentAt: string },
) => {
  const todo = await trx
    .selectFrom('todo')
    .select(['id', 'room_id', 'workspace_id', 'sender_user_id'])
    .where('message_id', '=', threadId)
    .where('needs_hand_in', '=', 1)
    .where('closed_at', 'is', null)
    .executeTakeFirst()
  if (!todo?.workspace_id) return

  if (threadUserId !== userId) {
    const isLookedAfter = await trx
      .selectFrom('workspace_member')
      .select('user_id')
      .where('user_id', '=', threadUserId)
      .where('linked_to_user_id', '=', userId)
      .where('workspace_id', '=', todo.workspace_id)
      .executeTakeFirst()
    if (!isLookedAfter) return
  }

  const id = makeKeyedId('todo_response', todo.id, threadUserId)
  const response = await trx
    .selectFrom('todo_response')
    .select('submitted_at')
    .where('id', '=', id)
    .$narrowType<{ submitted_at: string }>()
    .executeTakeFirst()
  const review = await trx
    .selectFrom('todo_review')
    .select(['verdict', 'reviewed_at'])
    .where('id', '=', makeKeyedId('todo_review', todo.id, threadUserId))
    .$narrowType<{ verdict: TodoReviewVerdict; reviewed_at: string }>()
    .executeTakeFirst()
  if (isAnswered(taskStateOf(response, review))) return

  await upsert(trx, 'todo_response', id, {
    todo_id: todo.id,
    room_id: todo.room_id,
    workspace_id: todo.workspace_id,
    thread_user_id: threadUserId,
    todo_sender_id: todo.sender_user_id,
    responded_by_user_id: userId,
    submitted_at: sentAt,
  })
}
