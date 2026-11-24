import type { Insertable, Kysely, Transaction } from 'kysely'

import type { Database } from '../schema.ts'

type Loose = Kysely<Record<string, { id: string } & Record<string, unknown>>>

/**
 * Writes a keyed row on the device: an update when the row exists, an insert when it does not. PowerSync's tables
 * are views, which take no INSERT OR REPLACE or ON CONFLICT. It runs in a transaction, so the two steps hold.
 */
const upsert = async <Table extends keyof Database>(
  db: Transaction<Database>,
  table: Table,
  id: string,
  values: Omit<Insertable<Database[Table]>, 'id'>,
) => {
  // Kysely cannot type a table chosen at run time, and the signature above already checks the values
  const loose = db as unknown as Loose
  const name: string = table

  const existing = await loose.selectFrom(name).select('id').where('id', '=', id).executeTakeFirst()
  if (existing) {
    await loose.updateTable(name).set(values).where('id', '=', id).execute()
    return
  }
  await loose
    .insertInto(name)
    .values({ ...values, id })
    .execute()
}

export default upsert
