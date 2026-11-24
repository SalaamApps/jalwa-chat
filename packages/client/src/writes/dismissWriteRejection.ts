import type { Kysely } from 'kysely'

import type { Database } from '../schema.ts'

// Clears a write the backend refused from the device's list of them, once the person has seen it
const dismissWriteRejection = async (db: Kysely<Database>, id: string) => {
  await db.deleteFrom('write_rejection').where('id', '=', id).execute()
}

export default dismissWriteRejection
