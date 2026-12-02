import { Kysely, PostgresDialect } from 'kysely'
import pg from 'pg'

import type { Database } from './types.ts'

// A room's seq and a file's size are bigint columns. Both stay far below Number.MAX_SAFE_INTEGER, so they are read
// as numbers rather than strings.
pg.types.setTypeParser(pg.types.builtins.INT8, (value) => Number(value))

// A date has no time zone, so it stays the `YYYY-MM-DD` text Postgres sends rather than becoming a local midnight
pg.types.setTypeParser(pg.types.builtins.DATE, (value) => value)

// Every request, upload and job lane shares the pool, so one that cannot get a connection in time fails rather than
// waiting for ever behind the others
const CONNECTION_WAIT_MS = 10 * 1000 // 10 secs

type CreateDatabaseOptions = {
  maxConnections?: number
}

const createDatabase = (connectionString: string, { maxConnections = 10 }: CreateDatabaseOptions = {}) => {
  const pool = new pg.Pool({ connectionString, max: maxConnections, connectionTimeoutMillis: CONNECTION_WAIT_MS })
  // Without a listener, an idle connection that drops, as when Postgres restarts, would end the process. The pool
  // opens another when it next needs one.
  pool.on('error', (error) => {
    console.error('[DATABASE] An idle connection dropped', error)
  })

  return new Kysely<Database>({ dialect: new PostgresDialect({ pool }) })
}

export default createDatabase
