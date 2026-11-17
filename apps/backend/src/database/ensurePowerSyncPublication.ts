import { type Kysely, sql } from 'kysely'

export const POWERSYNC_PUBLICATION = 'powersync'

/**
 * Makes the `powersync` publication list exactly the tables in the `sync` schema, so PowerSync replicates those and
 * nothing in `app`. Runs after every migration, so a migration that adds a synced table needs no publication step.
 * Uses an explicit list of tables rather than FOR TABLES IN SCHEMA, which needs a superuser that a managed database
 * may not give.
 */
const ensurePowerSyncPublication = async <T>(db: Kysely<T>) => {
  const { rows: tables } = await sql<{ tablename: string }>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'sync' ORDER BY tablename
  `.execute(db)
  const { rows: published } = await sql<{ tablename: string }>`
    SELECT tablename FROM pg_publication_tables WHERE pubname = ${POWERSYNC_PUBLICATION} AND schemaname = 'sync'
  `.execute(db)
  const { rows: publications } = await sql<{ pubname: string }>`
    SELECT pubname FROM pg_publication WHERE pubname = ${POWERSYNC_PUBLICATION}
  `.execute(db)

  const tableNames = tables.map((table) => table.tablename)
  const publishedNames = new Set(published.map((table) => table.tablename))
  const qualified = (names: string[]) => sql.join(names.map((name) => sql.table(`sync.${name}`)))

  if (publications.length === 0) {
    if (tableNames.length === 0) return
    await sql`CREATE PUBLICATION ${sql.id(POWERSYNC_PUBLICATION)} FOR TABLE ${qualified(tableNames)}`.execute(db)
    console.log(`[MIGRATE] Created the ${POWERSYNC_PUBLICATION} publication with ${tableNames.length} tables`)
    return
  }

  const missing = tableNames.filter((name) => !publishedNames.has(name))
  if (missing.length > 0) {
    await sql`ALTER PUBLICATION ${sql.id(POWERSYNC_PUBLICATION)} ADD TABLE ${qualified(missing)}`.execute(db)
    console.log(`[MIGRATE] Added ${missing.join(', ')} to the ${POWERSYNC_PUBLICATION} publication`)
  }
}

export default ensurePowerSyncPublication
