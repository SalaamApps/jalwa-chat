import { randomBytes } from 'node:crypto'

import { type Kysely, sql } from 'kysely'
import { afterAll, beforeAll, inject } from 'vitest'

import createDatabase from '../../src/database/createDatabase.ts'
import type { Database } from '../../src/database/types.ts'
import { withDatabaseName } from './databaseNames.ts'

export type TestDatabase = {
  db: Kysely<Database>
  url: string
}

/**
 * Gives the test file its own database, copied from the migrated template, and drops it when the file finishes.
 * Test files run in parallel without seeing each other's rows.
 *
 * @example
 * const testDatabase = setupTestDatabase()
 * it('should ...', async () => {
 *   await testDatabase.db.selectFrom('app.user').selectAll().execute()
 * })
 */
const setupTestDatabase = (): TestDatabase => {
  const adminDatabaseUrl = inject('adminDatabaseUrl')
  const templateDatabaseName = inject('templateDatabaseName')
  const databaseName = `jalwa_test_${randomBytes(6).toString('hex')}`
  const url = withDatabaseName(adminDatabaseUrl, databaseName)

  let db: Kysely<Database> | undefined

  beforeAll(async () => {
    const admin = createDatabase(adminDatabaseUrl, { maxConnections: 1 })
    await sql`CREATE DATABASE ${sql.id(databaseName)} TEMPLATE ${sql.id(templateDatabaseName)}`.execute(admin)
    await admin.destroy()

    db = createDatabase(url)
  })

  afterAll(async () => {
    await db?.destroy()

    const admin = createDatabase(adminDatabaseUrl, { maxConnections: 1 })
    await sql`DROP DATABASE IF EXISTS ${sql.id(databaseName)} WITH (FORCE)`.execute(admin)
    await admin.destroy()
  })

  return {
    get db() {
      if (!db) throw new Error('The test database is used before beforeAll ran')
      return db
    },
    url,
  }
}

export default setupTestDatabase
