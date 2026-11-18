import { type Kysely, sql } from 'kysely'

// A batch is sent again when its response is lost, so its refused writes must be recorded once
export const up = async (db: Kysely<unknown>) => {
  await sql`
    create unique index write_rejection_replay
    on sync.write_rejection (user_id, client_id, transaction_id, table_name, row_id, operation)
    nulls not distinct
  `.execute(db)
}

export const down = async (db: Kysely<unknown>) => {
  await db.schema.dropIndex('sync.write_rejection_replay').execute()
}
