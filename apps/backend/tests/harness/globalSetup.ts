import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql'
import { sql } from 'kysely'
import type { TestProject } from 'vitest/node'

import createDatabase from '../../src/database/createDatabase.ts'
import migrateToLatest from '../../src/database/migrateToLatest.ts'
import { getTemplateDatabaseName, withDatabaseName } from './databaseNames.ts'

declare module 'vitest' {
  // Vitest merges this declaration, which only works with an interface
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions
  interface ProvidedContext {
    adminDatabaseUrl: string
    templateDatabaseName: string
  }
}

const POSTGRES_IMAGE = 'postgres:18.7-alpine'

const startContainer = async () => {
  console.log('[TEST] Starting a disposable Postgres container')

  return new PostgreSqlContainer(POSTGRES_IMAGE)
    .withTmpFs({ '/var/lib/postgresql': 'rw' })
    .withCommand(['postgres', '-c', 'fsync=off', '-c', 'synchronous_commit=off', '-c', 'full_page_writes=off'])
    .start()
}

/**
 * Runs once per test project. Uses TEST_DATABASE_URL when it is set, as in CI, and otherwise starts a Postgres
 * container. Then builds a migrated template database that each test file copies.
 */
const setup = async (project: TestProject) => {
  let container: StartedPostgreSqlContainer | undefined
  let adminDatabaseUrl = process.env.TEST_DATABASE_URL

  if (!adminDatabaseUrl) {
    container = await startContainer()
    adminDatabaseUrl = container.getConnectionUri()
  }

  const templateDatabaseName = getTemplateDatabaseName(project.name)

  const admin = createDatabase(adminDatabaseUrl, { maxConnections: 1 })
  await sql`DROP DATABASE IF EXISTS ${sql.id(templateDatabaseName)} WITH (FORCE)`.execute(admin)
  await sql`CREATE DATABASE ${sql.id(templateDatabaseName)}`.execute(admin)
  await admin.destroy()

  const template = createDatabase(withDatabaseName(adminDatabaseUrl, templateDatabaseName), { maxConnections: 1 })
  await migrateToLatest(template)
  await template.destroy()

  project.provide('adminDatabaseUrl', adminDatabaseUrl)
  project.provide('templateDatabaseName', templateDatabaseName)

  return async () => {
    await container?.stop()
  }
}

export default setup
