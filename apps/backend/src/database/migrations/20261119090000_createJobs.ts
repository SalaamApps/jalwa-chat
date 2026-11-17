import { type Kysely, sql } from 'kysely'

export const up = async (db: Kysely<unknown>) => {
  await sql`CREATE TYPE app.job_lane AS ENUM ('urgent', 'bulk')`.execute(db)

  await db.schema
    .createTable('app.job')
    .addColumn('id', 'uuid', (column) => column.primaryKey().defaultTo(sql`uuidv7()`))
    .addColumn('kind', 'text', (column) => column.notNull())
    .addColumn('lane', sql`app.job_lane`, (column) => column.notNull())
    .addColumn('payload', 'jsonb', (column) => column.notNull())
    .addColumn('key', 'text')
    .addColumn('due_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .addColumn('attempts', 'integer', (column) => column.notNull().defaultTo(0))
    .addColumn('max_attempts', 'integer', (column) => column.notNull())
    .addColumn('locked_until', 'timestamptz')
    .addColumn('failed_at', 'timestamptz')
    .addColumn('last_error', 'text')
    .addColumn('created_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .execute()

  // The worker loop's one read: due jobs in a lane that have not failed
  await db.schema
    .createIndex('job_lane_due_at')
    .on('app.job')
    .columns(['lane', 'due_at'])
    .where(sql.ref('failed_at'), 'is', null)
    .execute()
  // A job that must exist once, such as the next run of a recurring job, has a key
  await db.schema.createIndex('job_key_unique').on('app.job').column('key').unique().execute()
}

export const down = async (db: Kysely<unknown>) => {
  await db.schema.dropTable('app.job').execute()
  await sql`DROP TYPE app.job_lane`.execute(db)
}
