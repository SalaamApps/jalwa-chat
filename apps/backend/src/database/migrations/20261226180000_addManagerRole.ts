import { type Kysely, sql } from 'kysely'

// What the manager started with, written out so this migration never changes with the code
const MANAGER_ACTIONS = [
  'room.create',
  'member.list',
  'support.open',
  'archive.read',
  'room.edit',
  'room.label',
  'room.add_member',
  'room.remove_member',
  'room.set_admin',
  'room.read',
  'message.post',
  'message.post_in_broadcast',
  'message.mention_all',
  'message.delete_any',
  'message.react',
  'message.pin',
  'poll.close_any',
  'todo.create',
  'todo.respond',
  'todo.review_any',
]

// Every organisation gets the built-in manager: runs the rooms they're in, and sees only the people in them, and owners
export const up = async (db: Kysely<unknown>) => {
  await sql`
    INSERT INTO app.role (organisation_id, built_in, name, actions, reach)
    SELECT id, 'manager', 'Manager', ${MANAGER_ACTIONS}::text[], 'shared_rooms' FROM app.organisation
    ON CONFLICT (organisation_id, built_in) WHERE built_in IS NOT NULL DO NOTHING
  `.execute(db)
}

export const down = async (db: Kysely<unknown>) => {
  await sql`DELETE FROM app.role WHERE built_in = 'manager'`.execute(db)
}
