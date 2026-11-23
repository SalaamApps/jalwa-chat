import type { Kysely } from 'kysely'

import type { Database } from '../schema.ts'
import type { MessageRow } from './selectRoomMessages.ts'

// One message, such as the first of a thread
const selectMessage = (db: Kysely<Database>, { messageId }: { messageId: string }) =>
  db.selectFrom('message').selectAll().where('id', '=', messageId).$castTo<MessageRow>()

export default selectMessage
