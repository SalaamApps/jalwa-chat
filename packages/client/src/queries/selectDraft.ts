import type { Kysely } from 'kysely'

import type { Database } from '../schema.ts'

// The person's unsent draft in a room on this device, if any
const selectDraft = (db: Kysely<Database>, { roomId }: { roomId: string }) =>
  db.selectFrom('draft').select(['room_id', 'content', 'quote', 'files', 'voice']).where('id', '=', roomId)

export default selectDraft
