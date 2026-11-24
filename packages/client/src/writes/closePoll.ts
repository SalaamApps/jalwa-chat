import type { Kysely } from 'kysely'

import type { Database } from '../schema.ts'

const closePoll = async (db: Kysely<Database>, pollId: string) => {
  await db.updateTable('poll').set({ closed_at: new Date().toISOString() }).where('id', '=', pollId).execute()
}

export default closePoll
