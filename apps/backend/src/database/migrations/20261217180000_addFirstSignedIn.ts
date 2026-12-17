import { type Kysely, sql } from 'kysely'

/**
 * When each person first signed in, and whether they have, beside their name in each room, so a message's read list
 * can grey out people who have never signed in. Earlier sign-ins are taken from the sessions and devices still kept.
 */
export const up = async (db: Kysely<unknown>) => {
  await db.schema.alterTable('app.user').addColumn('first_signed_in_at', 'timestamptz').execute()
  await db.schema
    .alterTable('sync.room_member')
    .addColumn('has_signed_in', 'boolean', (column) => column.notNull().defaultTo(false))
    .execute()

  await sql`
    UPDATE app.user u SET first_signed_in_at = first.at
    FROM (
      SELECT user_id, min(created_at) AS at FROM (
        SELECT user_id, created_at FROM app.session
        UNION ALL SELECT user_id, created_at FROM app.device
      ) sign_ins GROUP BY user_id
    ) first
    WHERE first.user_id = u.id AND u.first_signed_in_at IS NULL
  `.execute(db)

  await sql`
    UPDATE sync.room_member member SET has_signed_in = true
    FROM app.user u WHERE u.id = member.user_id AND u.first_signed_in_at IS NOT NULL AND NOT member.has_signed_in
  `.execute(db)
}

export const down = async (db: Kysely<unknown>) => {
  await db.schema.alterTable('sync.room_member').dropColumn('has_signed_in').execute()
  await db.schema.alterTable('app.user').dropColumn('first_signed_in_at').execute()
}
