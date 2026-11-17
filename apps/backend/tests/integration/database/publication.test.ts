import { sql } from 'kysely'
import { describe, expect, it } from 'vitest'

import ensurePowerSyncPublication from '../../../src/database/ensurePowerSyncPublication.ts'
import setupTestDatabase from '../../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

const readPublished = async () => {
  const { rows } = await sql<{ schemaname: string; tablename: string }>`
    SELECT schemaname, tablename FROM pg_publication_tables WHERE pubname = 'powersync' ORDER BY tablename
  `.execute(testDatabase.db)
  return rows
}

describe('the powersync publication', () => {
  it('should list every table in the sync schema and nothing from app', async () => {
    const { rows: syncTables } = await sql<{ tablename: string }>`
      SELECT tablename FROM pg_tables WHERE schemaname = 'sync' ORDER BY tablename
    `.execute(testDatabase.db)

    const published = await readPublished()

    expect(published.map((row) => row.tablename)).toEqual(syncTables.map((row) => row.tablename))
    expect(published.every((row) => row.schemaname === 'sync')).toBe(true)
  })

  it('should add a new synced table the next time it runs', async () => {
    await sql`CREATE TABLE sync.test_new_table (id uuid PRIMARY KEY)`.execute(testDatabase.db)

    await ensurePowerSyncPublication(testDatabase.db)

    expect((await readPublished()).map((row) => row.tablename)).toContain('test_new_table')
    await sql`DROP TABLE sync.test_new_table`.execute(testDatabase.db)
  })
})
