import type { Actor } from '@jalwa/shared/permissions/Actor'
import type { CanOptions } from '@jalwa/shared/permissions/can'
import { RoomKind } from '@jalwa/shared/rooms'
import type { Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'
import ForwardMismatchError from '../../errors/ForwardMismatchError.ts'
import ForwardNotAllowedError from '../../errors/ForwardNotAllowedError.ts'
import IdConflictError from '../../errors/IdConflictError.ts'
import assertCan from '../../permissions/assertCan.ts'
import findReactableMessageOrFail from '../messages/findReactableMessageOrFail.ts'
import postMessage from '../messages/postMessage.ts'

export type ForwardMessage = {
  // The copy's id, made on the device
  messageId: string
  // The id of the row beside the copy, made on the device
  forwardId: string
  sourceMessageId: string
  roomId: string
  // What the device copied. Left out over HTTP, where the backend copies it.
  content?: string
  // Ids for the copied attachment rows, by position. Made here when left out.
  attachmentIds?: string[]
  clientCreatedAt: Date
}

/**
 * Forwards a copy of a message into another room. The backend builds the copy from the original and refuses one whose
 * text differs, so nobody can forge "Forwarded from" someone. The copy keeps the first original's author and time
 * when the source is itself a forward, and shares the original's files. Polls, events, tasks, task replies, support conversations,
 * linked accounts' messages and rooms that turn forwarding off cannot be forwarded, nor can anything leave its
 * organisation.
 */
const forwardMessage = async (
  trx: Transaction<Database>,
  actor: Actor,
  { messageId, forwardId, sourceMessageId, roomId, content, attachmentIds = [], clientCreatedAt }: ForwardMessage,
  options: CanOptions = {},
) => {
  const existing = await trx
    .selectFrom('sync.message_forward')
    .selectAll()
    .where('id', '=', forwardId)
    .executeTakeFirst()
  if (existing) {
    if (existing.message_id === messageId && existing.room_id === roomId) return existing
    throw new IdConflictError()
  }

  const { message: sourceRow, target: sourceTarget } = await findReactableMessageOrFail(trx, actor, sourceMessageId)
  if (sourceRow.thread_user_id) throw new ForwardNotAllowedError()
  assertCan(actor, 'room.read', sourceTarget, options)

  const [source, sourceRoom, targetRoom, sourceForward, sourcePoll, sourceTodo, sourceEvent] = await Promise.all([
    trx.selectFrom('sync.message').selectAll().where('id', '=', sourceMessageId).executeTakeFirstOrThrow(),
    trx.selectFrom('app.room').selectAll().where('id', '=', sourceTarget.roomId).executeTakeFirstOrThrow(),
    trx.selectFrom('app.room').selectAll().where('id', '=', roomId).where('deleted_at', 'is', null).executeTakeFirst(),
    trx.selectFrom('sync.message_forward').selectAll().where('message_id', '=', sourceMessageId).executeTakeFirst(),
    trx.selectFrom('sync.poll').select('id').where('message_id', '=', sourceMessageId).executeTakeFirst(),
    trx.selectFrom('sync.todo').select('id').where('message_id', '=', sourceMessageId).executeTakeFirst(),
    trx.selectFrom('sync.calendar_event').select('id').where('message_id', '=', sourceMessageId).executeTakeFirst(),
  ])

  const sourceAuthorIsLinked = await trx
    .selectFrom('sync.workspace_member')
    .select('id')
    .where('workspace_id', '=', sourceRoom.workspace_id)
    .where('user_id', '=', source.author_user_id)
    .where('linked_to_user_id', 'is not', null)
    .executeTakeFirst()

  const isForwardable =
    targetRoom !== undefined &&
    targetRoom.organisation_id === sourceRoom.organisation_id &&
    sourceRoom.kind !== RoomKind.support &&
    sourceRoom.allow_forwarding &&
    !sourcePoll &&
    !sourceTodo &&
    !sourceEvent &&
    !sourceAuthorIsLinked
  if (!isForwardable) throw new ForwardNotAllowedError()
  if (content !== undefined && content !== source.content) throw new ForwardMismatchError()

  const copy = await postMessage(
    trx,
    actor,
    { id: messageId, roomId, content: source.content, clientCreatedAt, mentions: false },
    options,
  )

  const originalAuthor = await trx
    .selectFrom('app.user')
    .select(['name', 'preferred_name'])
    .where('id', '=', sourceForward?.original_author_user_id ?? source.author_user_id)
    .executeTakeFirstOrThrow()

  const forward = await trx
    .insertInto('sync.message_forward')
    .values({
      id: forwardId,
      message_id: copy.id,
      room_id: copy.room_id,
      workspace_id: copy.workspace_id,
      room_period_id: copy.room_period_id,
      week: copy.week,
      original_message_id: sourceForward?.original_message_id ?? source.id,
      original_room_id: sourceForward?.original_room_id ?? source.room_id,
      original_author_user_id: sourceForward?.original_author_user_id ?? source.author_user_id,
      original_author_name: originalAuthor.preferred_name ?? originalAuthor.name,
      original_created_at: sourceForward?.original_created_at ?? source.client_created_at,
    })
    .returningAll()
    .executeTakeFirstOrThrow()

  const sourceAttachments = await trx
    .selectFrom('sync.attachment')
    .selectAll()
    .where('message_id', '=', sourceMessageId)
    .orderBy('position')
    .execute()

  for (const attachment of sourceAttachments) {
    const inserted = await trx
      .insertInto('sync.attachment')
      .values({
        ...attachment,
        id: attachmentIds[attachment.position] ?? crypto.randomUUID(),
        message_id: copy.id,
        room_id: copy.room_id,
        workspace_id: copy.workspace_id,
        room_period_id: copy.room_period_id,
        week: copy.week,
        created_at: undefined,
      })
      .onConflict((conflict) => conflict.column('id').doNothing())
      .returning('id')
      .executeTakeFirst()
    if (!inserted) throw new IdConflictError()
  }

  return forward
}

export default forwardMessage
