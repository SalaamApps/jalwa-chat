import type { Kysely } from 'kysely'

// Where a managed account, which signs in with a username, gets the email of unread messages
export const up = async (db: Kysely<unknown>) => {
  await db.schema.alterTable('app.user').addColumn('digest_email', 'text').execute()
}

export const down = async (db: Kysely<unknown>) => {
  await db.schema.alterTable('app.user').dropColumn('digest_email').execute()
}
