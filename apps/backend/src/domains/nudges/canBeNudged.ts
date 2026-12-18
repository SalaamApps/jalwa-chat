import type { Target } from '@jalwa/shared/permissions/Actor'

import type { DatabaseExecutor } from '../../database/DatabaseExecutor.ts'
import type { Message } from '../../database/types.ts'
import loadActor from '../../permissions/loadActor.ts'
import canReadMessage from '../messages/canReadMessage.ts'

/**
 * Whether someone may be nudged about a message now: it isn't theirs, they can read it, they haven't read it yet, and
 * they haven't hidden its author, whose pushes they never get. Checked when asked and again as the push goes, as
 * any of it can change in between.
 */
const canBeNudged = async (db: DatabaseExecutor, message: Message, target: Target, userId: string) => {
  if (userId === message.author_user_id) return false
  if (!(await canReadMessage(db, await loadActor(db, userId), message, target))) return false

  const [hidden, read] = await Promise.all([
    db
      .selectFrom('sync.hidden_person')
      .select('id')
      .where('user_id', '=', userId)
      .where('hidden_user_id', '=', message.author_user_id)
      .executeTakeFirst(),
    // A thread's messages are read by the thread's own cursor, which this leaves out
    message.thread_id || message.thread_user_id
      ? undefined
      : db
          .selectFrom('sync.read_cursor')
          .select('id')
          .where('user_id', '=', userId)
          .where('room_id', '=', message.room_id)
          .where('thread_id', 'is', null)
          .where('thread_user_id', 'is', null)
          .where('read_seq', '>=', message.seq)
          .executeTakeFirst(),
  ])
  return !hidden && !read
}

export default canBeNudged
