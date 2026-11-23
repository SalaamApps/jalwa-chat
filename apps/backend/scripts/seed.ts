import config from '../src/config.ts'
import createDatabase from '../src/database/createDatabase.ts'
import migrateToLatest from '../src/database/migrateToLatest.ts'
import createS3Storage from '../src/infra/storage/createS3Storage.ts'
import ensureRecurringJobs from '../src/jobs/ensureRecurringJobs.ts'
import resetDatabase from './seed/resetDatabase.ts'
import seedE2eData, { E2E_PASSWORD } from './seed/seedE2eData.ts'

// Wipes the database and seeds the data the app's end-to-end tests expect. See docs/contributing/testing.md. It runs
// only on a local database, never in production.
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', 'postgres'])
const databaseUrl = new URL(config.DATABASE_URL)
// The driver lets ?host= stand in for the URL's host
const isLocal =
  LOCAL_HOSTS.has(databaseUrl.hostname) &&
  !databaseUrl.searchParams.has('host') &&
  !databaseUrl.searchParams.has('hostaddr')
if (config.NODE_ENV === 'production' || !isLocal) {
  throw new Error(
    "The seeder empties the database, so it runs only on a local database, with no host in the URL's query, and never in production.",
  )
}

const db = createDatabase(config.DATABASE_URL)
const { storage, ensureBucket } = createS3Storage({
  endpoint: config.S3_ENDPOINT,
  publicEndpoint: config.S3_PUBLIC_ENDPOINT,
  region: config.S3_REGION,
  bucket: config.S3_BUCKET,
  accessKeyId: config.S3_ACCESS_KEY_ID,
  secretAccessKey: config.S3_SECRET_ACCESS_KEY,
  forcePathStyle: config.S3_FORCE_PATH_STYLE,
})

try {
  await migrateToLatest(db)
  if (config.S3_CREATE_BUCKET) await ensureBucket()
  await resetDatabase(db)
  await seedE2eData(db, storage)
  // The wipe took the recurring jobs, such as auto-delete and ending guests, which a starting backend adds
  await ensureRecurringJobs(db)
  console.log(`[SEED] Seeded. Email accounts sign in with a code from Mailpit; managed accounts with "greenfield", their
username and "${E2E_PASSWORD}".`)
} finally {
  await db.destroy()
}
