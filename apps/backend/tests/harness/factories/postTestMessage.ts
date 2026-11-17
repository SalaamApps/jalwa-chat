import type { Actor } from '@jalwa/shared/permissions/Actor'
import type { Kysely } from 'kysely'

import type { Database } from '../../../src/database/types.ts'
import postMessage, { type PostMessage } from '../../../src/domains/messages/postMessage.ts'

const postTestMessage = async (
  db: Kysely<Database>,
  actor: Actor,
  { roomId, content = 'Hello', ...rest }: Partial<PostMessage> & { roomId: string },
) =>
  db.transaction().execute((trx) =>
    postMessage(trx, actor, {
      id: crypto.randomUUID(),
      roomId,
      content,
      clientCreatedAt: new Date(),
      ...rest,
    }),
  )

export default postTestMessage
