import makeKeyedId from '@jalwa/shared/ids/makeKeyedId'
import type { Actor } from '@jalwa/shared/permissions/Actor'
import { PushKind } from '@jalwa/shared/pushes'
import type { Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'
import canReadMessage from '../messages/canReadMessage.ts'
import setRoomPreference from '../preferences/setRoomPreference.ts'
import setReadCursor, { makeReadCursorId } from '../reading/setReadCursor.ts'
import renderPushText from './renderPushText.ts'

const TITLE_PREFIXES: Record<PushKind, string> = {
  [PushKind.message]: '',
  [PushKind.reminder]: 'Reminder: ',
  [PushKind.due]: 'Due tomorrow: ',
}

type ReceivePush = {
  messageId: string
  kind: PushKind
  // Mark read from the notification, rather than only that it arrived
  read: boolean
}

/**
 * Takes a push's receipt: the message arrived, or was marked read from the notification. Answers the text to show, or
 * null for a message marked read, gone, or that the actor can no longer read. Someone removed from the room since is
 * refused, as on any cursor move.
 */
const receivePush = async (trx: Transaction<Database>, actor: Actor, { messageId, kind, read }: ReceivePush) => {
  const message = await trx.selectFrom('sync.message').selectAll().where('id', '=', messageId).executeTakeFirst()
  if (!message) return null
  const roomId = message.room_id

  // A thread's messages have no receipts
  if (!message.thread_id && !message.thread_user_id) {
    await setReadCursor(trx, actor, {
      id: makeReadCursorId(actor.userId, roomId, null, null),
      roomId,
      readSeq: read ? message.seq : 0,
      receivedSeq: message.seq,
    })
    // As Mark read in the app, which also clears a room marked unread by hand
    if (read) {
      await setRoomPreference(trx, actor, {
        id: makeKeyedId('room_preference', actor.userId, roomId),
        roomId,
        changes: { markedUnread: false },
        updatedAt: new Date(),
      })
    }
  }
  if (read || !(await canReadMessage(trx, actor, messageId))) return null

  const room = await trx.selectFrom('app.room').select('name').where('id', '=', roomId).executeTakeFirstOrThrow()
  const { title, body } = await renderPushText(trx, message, room.name)
  return { title: `${TITLE_PREFIXES[kind]}${title}`, body }
}

export default receivePush
