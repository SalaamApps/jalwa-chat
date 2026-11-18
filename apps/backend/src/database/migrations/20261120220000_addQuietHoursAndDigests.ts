import { type Kysely, sql } from 'kysely'

export const up = async (db: Kysely<unknown>) => {
  // The workspace's quiet hours, as HH:MM in its time zone, when nothing but @important pushes to its members
  await db.schema
    .alterTable('app.workspace')
    .addColumn('quiet_hours_start', 'text')
    .addColumn('quiet_hours_end', 'text')
    .execute()

  // When each person's last daily digest went out, so the hourly job sends it once a day
  await db.schema
    .createTable('app.digest_sent')
    .addColumn('user_id', 'uuid', (column) => column.primaryKey().references('app.user.id'))
    .addColumn('sent_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .execute()
}

export const down = async (db: Kysely<unknown>) => {
  await db.schema.dropTable('app.digest_sent').execute()
  await db.schema.alterTable('app.workspace').dropColumn('quiet_hours_start').dropColumn('quiet_hours_end').execute()
}
