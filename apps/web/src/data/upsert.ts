import type { LockContext } from '@powersync/web'

/**
 * Writes a keyed row on the device: an update when the row exists, an insert when it does not. PowerSync's tables
 * are views, which take no INSERT OR REPLACE. The table and column names come from the app, never from people.
 */
const upsert = async (db: LockContext, table: string, id: string, values: Record<string, unknown>) => {
  const names = Object.keys(values)
  const existing = await db.getOptional(`SELECT id FROM ${table} WHERE id = ?`, [id])

  if (existing) {
    await db.execute(`UPDATE ${table} SET ${names.map((name) => `${name} = ?`).join(', ')} WHERE id = ?`, [
      ...Object.values(values),
      id,
    ])
    return
  }
  await db.execute(`INSERT INTO ${table} (id, ${names.join(', ')}) VALUES (?${', ?'.repeat(names.length)})`, [
    id,
    ...Object.values(values),
  ])
}

export default upsert
