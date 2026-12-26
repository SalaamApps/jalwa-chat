import type { Kysely } from 'kysely'

// So the provisioning API counts an organisation's recent messages without reading every message
export const up = async (db: Kysely<unknown>) => {
  await db.schema
    .createIndex('message_workspace_id_created_at')
    .on('sync.message')
    .columns(['workspace_id', 'created_at'])
    .execute()
}

export const down = async (db: Kysely<unknown>) => {
  await db.schema.dropIndex('sync.message_workspace_id_created_at').execute()
}
