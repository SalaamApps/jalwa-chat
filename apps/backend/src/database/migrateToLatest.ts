import fs from 'node:fs/promises'
import path from 'node:path'

import type { Kysely } from 'kysely'
import { FileMigrationProvider, Migrator } from 'kysely/migration'

import ensurePowerSyncPublication from './ensurePowerSyncPublication.ts'

const MIGRATIONS_FOLDER = path.join(import.meta.dirname, 'migrations')

/**
 * Runs every pending migration, then brings the PowerSync publication in step with the `sync` schema. Kysely takes a
 * lock in Postgres first, so several instances starting at once run each migration exactly once.
 */
const migrateToLatest = async <T>(db: Kysely<T>) => {
  const migrator = new Migrator({
    db,
    provider: new FileMigrationProvider({ fs, path, migrationFolder: MIGRATIONS_FOLDER }),
    migrationTableSchema: 'app',
  })

  const { error, results = [] } = await migrator.migrateToLatest()

  for (const result of results) {
    if (result.status === 'Success') console.log(`[MIGRATE] Applied ${result.migrationName}`)
    if (result.status === 'Error') console.error(`[MIGRATE] Failed ${result.migrationName}`)
  }

  if (error) throw error instanceof Error ? error : new Error('Migration failed', { cause: error })

  await ensurePowerSyncPublication(db)
}

export default migrateToLatest
