import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql'
import { GenericContainer, type StartedTestContainer, Wait } from 'testcontainers'
import { sql } from 'kysely'
import type { TestProject } from 'vitest/node'

import createDatabase from '../../src/database/createDatabase.ts'
import createS3Storage from '../../src/infra/storage/createS3Storage.ts'
import migrateToLatest from '../../src/database/migrateToLatest.ts'
import { getTemplateDatabaseName, withDatabaseName } from './databaseNames.ts'

declare module 'vitest' {
  // Vitest merges this declaration, which only works with an interface
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions
  interface ProvidedContext {
    adminDatabaseUrl: string
    templateDatabaseName: string
    s3Endpoint: string
    s3Bucket: string
  }
}

const POSTGRES_IMAGE = 'postgres:18.7-alpine'
const STORAGE_IMAGE = 'rustfs/rustfs:1.0.4'
export const TEST_S3_CREDENTIALS = { accessKeyId: 'jalwa-test', secretAccessKey: 'jalwa-test-secret' }

const startContainer = async () => {
  console.log('[TEST] Starting a disposable Postgres container')

  return new PostgreSqlContainer(POSTGRES_IMAGE)
    .withTmpFs({ '/var/lib/postgresql': 'rw' })
    .withCommand(['postgres', '-c', 'fsync=off', '-c', 'synchronous_commit=off', '-c', 'full_page_writes=off'])
    .start()
}

const startStorageContainer = async () => {
  console.log('[TEST] Starting a disposable S3-compatible storage container')

  return new GenericContainer(STORAGE_IMAGE)
    .withCommand(['/data'])
    .withEnvironment({
      RUSTFS_ACCESS_KEY: TEST_S3_CREDENTIALS.accessKeyId,
      RUSTFS_SECRET_KEY: TEST_S3_CREDENTIALS.secretAccessKey,
    })
    .withExposedPorts(9000)
    .withWaitStrategy(Wait.forListeningPorts())
    .start()
}

/**
 * Runs once per test project. Uses TEST_DATABASE_URL when it is set, as in CI, and otherwise starts a Postgres
 * container. Then builds a migrated template database that each test file copies.
 */
const setup = async (project: TestProject) => {
  let container: StartedPostgreSqlContainer | undefined
  let storageContainer: StartedTestContainer | undefined
  let adminDatabaseUrl = process.env.TEST_DATABASE_URL
  let s3Endpoint = process.env.TEST_S3_ENDPOINT

  if (!adminDatabaseUrl) {
    container = await startContainer()
    adminDatabaseUrl = container.getConnectionUri()
  }

  if (!s3Endpoint) {
    storageContainer = await startStorageContainer()
    s3Endpoint = `http://${storageContainer.getHost()}:${storageContainer.getMappedPort(9000)}`
  }

  const s3Bucket = `jalwa-test-${project.name}`
  const { ensureBucket } = createS3Storage({
    endpoint: s3Endpoint,
    region: 'us-east-1',
    bucket: s3Bucket,
    forcePathStyle: true,
    ...TEST_S3_CREDENTIALS,
  })
  await ensureBucket()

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
  project.provide('s3Endpoint', s3Endpoint)
  project.provide('s3Bucket', s3Bucket)

  return async () => {
    await Promise.all([container?.stop(), storageContainer?.stop()])
  }
}

export default setup
