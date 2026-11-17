import type { Kysely } from 'kysely'

import type { Database } from '../../database/types.ts'
import hashSecret from './hashSecret.ts'

const LAST_USED_PRECISION_MS = 60 * 1000 // 1 min

/**
 * Finds the live session a bearer token belongs to, or null. A revoked session or a deleted account has none.
 */
const findSessionByToken = async (db: Kysely<Database>, token: string) => {
  const session = await db
    .selectFrom('app.session')
    .innerJoin('app.user', 'app.user.id', 'app.session.user_id')
    .select(['app.session.id', 'app.session.user_id', 'app.session.last_used_at'])
    .where('app.session.token_hash', '=', hashSecret(token))
    .where('app.session.revoked_at', 'is', null)
    .where('app.user.deleted_at', 'is', null)
    .executeTakeFirst()

  if (!session) return null

  // Writing on every request would add a row update to each one, so the time is kept to the nearest minute
  if (Date.now() - session.last_used_at.getTime() > LAST_USED_PRECISION_MS) {
    await db.updateTable('app.session').set({ last_used_at: new Date() }).where('id', '=', session.id).execute()
  }

  return { id: session.id, userId: session.user_id }
}

export default findSessionByToken
