import { type Kysely, sql } from 'kysely'

// Joining, leaving or changing role in a workspace works out again which of its open tasks ask the person
export const up = async (db: Kysely<unknown>) => {
  await sql`CREATE INDEX todo_open_workspace_id ON sync.todo (workspace_id) WHERE closed_at IS NULL`.execute(db)
}

export const down = async (db: Kysely<unknown>) => {
  await sql`DROP INDEX sync.todo_open_workspace_id`.execute(db)
}
