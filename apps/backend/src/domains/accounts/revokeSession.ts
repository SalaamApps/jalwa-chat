import type { Kysely } from 'kysely'

import type { Database } from '../../database/types.ts'

const revokeSession = async (db: Kysely<Database>, sessionId: string) => {
  await db
    .updateTable('app.session')
    .set({ revoked_at: new Date() })
    .where('id', '=', sessionId)
    .where('revoked_at', 'is', null)
    .execute()
}

export default revokeSession
