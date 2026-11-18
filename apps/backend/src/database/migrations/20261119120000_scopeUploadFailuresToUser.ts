import { type Kysely, sql } from 'kysely'

// A client id comes from the device, so failures are counted per person too, or one person could park another's write
export const up = async (db: Kysely<unknown>) => {
  await sql`
    alter table app.upload_failure
      drop constraint upload_failure_pkey,
      add constraint upload_failure_pkey primary key (user_id, client_id, transaction_id)
  `.execute(db)
}

export const down = async (db: Kysely<unknown>) => {
  await sql`
    alter table app.upload_failure
      drop constraint upload_failure_pkey,
      add constraint upload_failure_pkey primary key (client_id, transaction_id)
  `.execute(db)
}
