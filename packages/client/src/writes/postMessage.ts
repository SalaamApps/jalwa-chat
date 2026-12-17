import type { AttachmentKind } from '@jalwa/shared/messages'
import type { Kysely } from 'kysely'
import { v4 as uuidv4 } from 'uuid'

import type { Database } from '../schema.ts'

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
 * them together. Returns the message's id.
 */
const postMessage = async (db: Kysely<Database>, message: PostMessage) => {
  const messageId = uuidv4()
  const ids = { room_id: message.roomId, workspace_id: message.workspaceId }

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
        client_created_at: new Date().toISOString(),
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

  return messageId
}

export default postMessage
