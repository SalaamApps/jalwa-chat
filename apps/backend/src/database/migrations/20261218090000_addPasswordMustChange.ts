import type { Kysely } from 'kysely'

// A password an admin set, from a sign-in slip, that its person replaces with their own when they first sign in
export const up = async (db: Kysely<unknown>) => {
  await db.schema
    .alterTable('app.password_credential')
    .addColumn('must_change', 'boolean', (column) => column.notNull().defaultTo(false))
    .execute()
}

export const down = async (db: Kysely<unknown>) => {
  await db.schema.alterTable('app.password_credential').dropColumn('must_change').execute()
}
