import makeKeyedId from '@jalwa/shared/ids/makeKeyedId'
import type { Actor } from '@jalwa/shared/permissions/Actor'
import { PushKind } from '@jalwa/shared/pushes'
import { type Kysely, sql } from 'kysely'

import type { Database } from '../../database/types.ts'
import assertCan from '../../permissions/assertCan.ts'
import canReadMessage from '../messages/canReadMessage.ts'
import setRoomPreference from '../preferences/setRoomPreference.ts'
import setReadCursor, { makeReadCursorId } from '../reading/setReadCursor.ts'
import findRoomTargetOrFail from '../rooms/findRoomTargetOrFail.ts'
import renderPushText from './renderPushText.ts'

const TITLE_PREFIXES: Record<PushKind, string> = {
  [PushKind.message]: '',
  [PushKind.reminder]: 'Reminder: ',
  [PushKind.important]: 'Reminder: ',
  [PushKind.due]: 'Due tomorrow: ',
  [PushKind.overdue]: 'Overdue: ',
  [PushKind.event]: 'Coming up: ',
  [PushKind.vote]: 'Please vote: ',
  [PushKind.nudge]: 'Nudge: ',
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
const receivePush = async (db: Kysely<Database>, actor: Actor, { messageId, kind, read }: ReceivePush) => {
  const message = await db.selectFrom('sync.message').selectAll().where('id', '=', messageId).executeTakeFirst()
  if (!message) return null
  const roomId = message.room_id
  const { room, target } = await findRoomTargetOrFail(db, roomId)
  assertCan(actor, 'room.read', target)

  const text =
    !read && (await canReadMessage(db, actor, message, target)) ? await renderPushText(db, message, room.name) : null

  // A thread's messages have no receipts. Every phone's cursor move waits for the room's one receipts job, so its
  // transaction is kept short, with the text read before it
  if (!message.thread_id && !message.thread_user_id) {
    await db.transaction().execute(async (trx) => {
      // A big room's phones all answer at once, and one at a time waiting for the disk is too slow for them. A crash
      // could lose the last moment's ticks, which reading the message or the room's next push makes good
      if (!read) await sql`SET LOCAL synchronous_commit = off`.execute(trx)

      // As Mark read in the app, which also clears a room marked unread by hand
      if (read) {
        await setRoomPreference(trx, actor, {
          id: makeKeyedId('room_preference', actor.userId, roomId),
          roomId,
          changes: { markedUnread: false, unreadFromSeq: null },
          updatedAt: new Date(),
        })
      }
      await setReadCursor(trx, actor, {
        id: makeReadCursorId(actor.userId, roomId, null, null),
        roomId,
        readSeq: read ? message.seq : 0,
        receivedSeq: message.seq,
      })
    })
  }

  return text && { title: `${TITLE_PREFIXES[kind]}${text.title}`, body: text.body }
}

export default receivePush
