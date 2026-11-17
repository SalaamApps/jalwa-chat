import { sql } from 'kysely'
import { describe, expect, it } from 'vitest'

import setupTestDatabase from '../../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

describe('migrations', () => {
  it('should create the app and sync schemas', async () => {
    const { rows } = await sql<{ nspname: string }>`
      SELECT nspname FROM pg_namespace WHERE nspname IN ('app', 'sync') ORDER BY nspname
    `.execute(testDatabase.db)

    expect(rows.map((row) => row.nspname)).toEqual(['app', 'sync'])
  })
})
