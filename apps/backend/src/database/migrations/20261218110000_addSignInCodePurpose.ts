import type { Kysely } from 'kysely'

// What a code was sent for, so one sent to sign in can't confirm deleting the account, nor the other way round
export const up = async (db: Kysely<unknown>) => {
  await db.schema
    .alterTable('app.sign_in_code')
    .addColumn('purpose', 'text', (column) => column.notNull().defaultTo('sign_in'))
    .execute()
}

export const down = async (db: Kysely<unknown>) => {
  await db.schema.alterTable('app.sign_in_code').dropColumn('purpose').execute()
}
