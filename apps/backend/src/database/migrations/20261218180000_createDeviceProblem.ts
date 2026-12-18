import { type Kysely, sql } from 'kysely'

// What went wrong on a phone, as it reports it, so an admin can see why someone misses messages. A few are kept for
// each device, and they go with it
export const up = async (db: Kysely<unknown>) => {
  await db.schema
    .createTable('app.device_problem')
    .addColumn('id', 'uuid', (column) => column.primaryKey().defaultTo(sql`uuidv7()`))
    .addColumn('device_id', 'uuid', (column) => column.notNull().references('app.device.id').onDelete('cascade'))
    .addColumn('kind', 'text', (column) => column.notNull())
    .addColumn('message', 'text', (column) => column.notNull())
    .addColumn('app_version', 'text', (column) => column.notNull())
    .addColumn('occurred_at', 'timestamptz', (column) => column.notNull())
    .addColumn('created_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .execute()

  // Unique, so a report sent again after its answer was lost adds nothing
  await db.schema
    .createIndex('device_problem_device_id_occurred_at_kind')
    .on('app.device_problem')
    .columns(['device_id', 'occurred_at', 'kind'])
    .unique()
    .execute()
}

export const down = async (db: Kysely<unknown>) => {
  await db.schema.dropTable('app.device_problem').execute()
}
