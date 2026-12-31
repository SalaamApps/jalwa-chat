import { type Kysely, sql } from 'kysely'

// Written out so this migration never changes with the code
const ACTION = 'message.view_info_any'

// The built-in admin and manager may open Message info on anyone's message, as owners may. An owner who took it away
// from a built-in role before this ran couldn't have, as it didn't exist, so every built-in admin and manager gets it.
export const up = async (db: Kysely<unknown>) => {
  await sql`
    UPDATE app.role SET actions = array_append(actions, ${ACTION}), updated_at = now()
    WHERE built_in IN ('admin', 'manager') AND NOT ${ACTION} = ANY(actions)
  `.execute(db)
  await sql`
    UPDATE sync.workspace_member member
    SET role_actions = member.role_actions || to_jsonb(ARRAY[${ACTION}]::text[]), updated_at = now()
    FROM app.role role
    WHERE role.id = member.role_id
      AND (member.via_ownership OR role.built_in IN ('admin', 'manager'))
      AND NOT member.role_actions ? ${ACTION}
  `.execute(db)
}

export const down = async (db: Kysely<unknown>) => {
  await sql`UPDATE app.role SET actions = array_remove(actions, ${ACTION}) WHERE ${ACTION} = ANY(actions)`.execute(db)
  await sql`
    UPDATE sync.workspace_member SET role_actions = role_actions - ${ACTION} WHERE role_actions ? ${ACTION}
  `.execute(db)
}
