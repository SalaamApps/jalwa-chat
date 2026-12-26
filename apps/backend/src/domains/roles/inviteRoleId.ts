import { sql } from 'kysely'

// The role an app.invite row gives: its role_id, or for one the version from before roles were given wrote, the
// built-in its role names
const inviteRoleId = sql<string>`COALESCE(app.invite.role_id, (
  SELECT built_in_role.id FROM app.role built_in_role
  WHERE built_in_role.organisation_id = app.invite.organisation_id AND built_in_role.built_in = app.invite.role::text
))`

export default inviteRoleId
