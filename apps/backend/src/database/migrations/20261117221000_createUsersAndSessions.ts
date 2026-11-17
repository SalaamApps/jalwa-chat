import { type Kysely, sql } from 'kysely'

export const up = async (db: Kysely<unknown>) => {
  await db.schema
    .createTable('app.user')
    .addColumn('id', 'uuid', (column) => column.primaryKey().defaultTo(sql`uuidv7()`))
    .addColumn('email', 'text')
    .addColumn('name', 'text')
    .addColumn('preferred_name', 'text')
    .addColumn('title', 'text')
    .addColumn('created_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .addColumn('updated_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .addColumn('deleted_at', 'timestamptz')
    .addCheckConstraint('user_email_is_lowercase', sql`email = lower(email)`)
    .execute()

  // Managed accounts have no email, so the address is unique only where there is one
  await db.schema
    .createIndex('user_email_unique')
    .on('app.user')
    .column('email')
    .unique()
    .where(sql.ref('email'), 'is not', null)
    .execute()

  await db.schema
    .createTable('app.session')
    .addColumn('id', 'uuid', (column) => column.primaryKey().defaultTo(sql`uuidv7()`))
    .addColumn('user_id', 'uuid', (column) => column.notNull().references('app.user.id'))
    .addColumn('token_hash', 'text', (column) => column.notNull())
    .addColumn('created_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .addColumn('last_used_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .addColumn('revoked_at', 'timestamptz')
    .execute()

  await db.schema.createIndex('session_token_hash_unique').on('app.session').column('token_hash').unique().execute()
  await db.schema.createIndex('session_user_id').on('app.session').column('user_id').execute()
}

export const down = async (db: Kysely<unknown>) => {
  await db.schema.dropTable('app.session').execute()
  await db.schema.dropTable('app.user').execute()
}
