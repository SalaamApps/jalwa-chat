import { sql } from 'kysely'
import { afterEach, describe, expect, it, vi } from 'vitest'

import createDatabase from '../../../src/database/createDatabase.ts'
import setupTestDatabase from '../../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()
afterEach(() => {
  vi.restoreAllMocks()
})

describe('createDatabase', () => {
  it('should survive Postgres closing an idle connection, and open another', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const db = createDatabase(testDatabase.url, { maxConnections: 1 })
    const { rows } = await sql<{ pid: number }>`SELECT pg_backend_pid() AS pid`.execute(db)

    await sql`SELECT pg_terminate_backend(${rows[0]?.pid})`.execute(testDatabase.db)
    await vi.waitFor(() => {
      expect(error).toHaveBeenCalledWith('[DATABASE] An idle connection dropped', expect.any(Error))
    })

    expect((await sql`SELECT 1 AS one`.execute(db)).rows).toEqual([{ one: 1 }])
    await db.destroy()
  })
})
