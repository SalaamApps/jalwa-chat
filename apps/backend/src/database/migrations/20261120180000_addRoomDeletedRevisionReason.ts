import { type Kysely, sql } from 'kysely'

export const up = async (db: Kysely<unknown>) => {
  // What a deleted room's messages said, archived as the room goes
  await sql`ALTER TYPE app.message_revision_reason ADD VALUE 'room_deleted'`.execute(db)
}

// Postgres cannot take a value out of an enum, and an unused one does no harm
export const down = async () => {}
