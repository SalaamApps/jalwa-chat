import type { CommonPowerSyncDatabase } from '@powersync/common'

type Queue = Pick<CommonPowerSyncDatabase, 'get'>

/**
 * How many changes the person made are waiting to be sent, to ask before signing out, which deletes them. Leaves out
 * read and received positions, which the app moves by itself a few seconds after sign-in; one lost only shows a
 * message as unread again. Reads PowerSync's queue table, whose rows name their table in data.type, as
 * CrudEntry.fromRow in @powersync/shared-internals reads them: check it still does when PowerSync moves.
 */
const countUnsentChanges = async (db: Queue): Promise<number> => {
  const { count } = await db.get<{ count: number }>(
    `SELECT count(*) AS count FROM ps_crud WHERE json_extract(data, '$.type') IS NOT 'read_cursor'`,
  )
  return count
}

export default countUnsentChanges
