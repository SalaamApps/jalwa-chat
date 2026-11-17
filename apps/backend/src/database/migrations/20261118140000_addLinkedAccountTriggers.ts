import { type Kysely, sql } from 'kysely'

import readTriggerSql from '../readTriggerSql.ts'

export const up = async (db: Kysely<unknown>) => {
  await (await readTriggerSql('room_member_linked_account_has_main')).execute(db)
  await (await readTriggerSql('workspace_member_linked_account_has_main')).execute(db)

  await db.schema
    .createIndex('room_member_source_linked_user_id')
    .on('app.room_member_source')
    .column('linked_user_id')
    .where(sql.ref('linked_user_id'), 'is not', null)
    .execute()
}

export const down = async (db: Kysely<unknown>) => {
  await db.schema.dropIndex('app.room_member_source_linked_user_id').execute()
  await sql`DROP TRIGGER workspace_member_linked_account_has_main ON sync.workspace_member`.execute(db)
  await sql`DROP TRIGGER room_member_linked_account_has_main ON sync.room_member`.execute(db)
  await sql`DROP FUNCTION app.check_workspace_member_linked_account_has_main`.execute(db)
  await sql`DROP FUNCTION app.check_room_member_linked_account_has_main`.execute(db)
}
