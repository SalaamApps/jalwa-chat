import { Kysely, PostgresDialect } from 'kysely'
import pg from 'pg'

import type { Database } from './types.ts'

// A room's seq and a file's size are bigint columns. Both stay far below Number.MAX_SAFE_INTEGER, so they are read
// as numbers rather than strings.
pg.types.setTypeParser(pg.types.builtins.INT8, (value) => Number(value))

// A date has no time zone, so it stays the `YYYY-MM-DD` text Postgres sends rather than becoming a local midnight
pg.types.setTypeParser(pg.types.builtins.DATE, (value) => value)

type CreateDatabaseOptions = {
  maxConnections?: number
}

const createDatabase = (connectionString: string, { maxConnections = 10 }: CreateDatabaseOptions = {}) => {
  const pool = new pg.Pool({ connectionString, max: maxConnections })
  return new Kysely<Database>({ dialect: new PostgresDialect({ pool }) })
}

export default createDatabase
