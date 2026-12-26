import { type Kysely, sql } from 'kysely'

// What the built-in roles allowed when roles became rows, written out so this migration never changes with the code
const ADMIN_ACTIONS = [
  'workspace.edit',
  'room.create',
  'member.list',
  'member.invite',
  'member.manage_accounts',
  'member.link',
  'member.remove',
  'member.set_role',
  'label.manage',
  'support.open',
  'archive.read',
  'room.list',
  'activity.read',
  'room.read_all',
  'room.edit',
  'room.delete',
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
const MEMBER_ACTIONS = ['support.open']

// Workspace roles become rows each organisation's owners may change, starting with admin and member. Each workspace
// membership names its role, and carries a copy of what it allows, so permission checks, projections and the apps
// read it from the row they already have. The role column stays for app versions from before, kept in step.
export const up = async (db: Kysely<unknown>) => {
  await db.schema
    .createTable('app.role')
    .addColumn('id', 'uuid', (column) => column.primaryKey().defaultTo(sql`uuidv7()`))
    .addColumn('organisation_id', 'uuid', (column) => column.notNull().references('app.organisation.id'))
    // The built-in role it is, which can't be deleted. Null for a role an owner made.
    .addColumn('built_in', 'text', (column) => column.check(sql`built_in IN ('admin', 'manager', 'member')`))
    .addColumn('name', 'text', (column) => column.notNull())
    .addColumn('actions', sql`text[]`, (column) => column.notNull())
    .addColumn('reach', 'text', (column) =>
      column
        .notNull()
        .defaultTo('workspace')
        .check(sql`reach IN ('workspace', 'shared_rooms')`),
    )
    .addColumn('created_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .addColumn('updated_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .addColumn('deleted_at', 'timestamptz')
    // Lets memberships reference the pair, so a membership never names another organisation's role
    .addUniqueConstraint('role_id_organisation_id_unique', ['id', 'organisation_id'])
    .execute()

  await db.schema.createIndex('role_organisation_id').on('app.role').column('organisation_id').execute()
  await db.schema
    .createIndex('role_organisation_built_in_unique')
    .on('app.role')
    .columns(['organisation_id', 'built_in'])
    .unique()
    .where(sql.ref('built_in'), 'is not', null)
    .execute()

  await sql`
    INSERT INTO app.role (organisation_id, built_in, name, actions)
    SELECT organisation.id, built_in.key, built_in.name, built_in.actions
    FROM app.organisation organisation
    CROSS JOIN (VALUES
      ('admin', 'Admin', ${ADMIN_ACTIONS}::text[]),
      ('member', 'Standard user', ${MEMBER_ACTIONS}::text[])
    ) AS built_in (key, name, actions)
  `.execute(db)

  await db.schema
    .alterTable('sync.workspace_member')
    .addColumn('role_id', 'uuid')
    // The role's actions and reach, copied on by projectWorkspaceRoles. An owner's are everything an admin starts with.
    .addColumn('role_actions', 'jsonb', (column) => column.notNull().defaultTo(sql`'[]'::jsonb`))
    .addColumn('role_reach', 'text', (column) => column.notNull().defaultTo('workspace'))
    .execute()

  await sql`
    UPDATE sync.workspace_member member
    SET role_id = role.id,
      role_actions = CASE WHEN member.via_ownership THEN ${JSON.stringify(ADMIN_ACTIONS)}::jsonb ELSE to_jsonb(role.actions) END
    FROM app.role role
    WHERE role.organisation_id = member.organisation_id AND role.built_in = member.role::text
  `.execute(db)

  await db.schema
    .alterTable('sync.workspace_member')
    .alterColumn('role_id', (column) => column.setNotNull())
    .execute()
  await db.schema
    .alterTable('sync.workspace_member')
    .addForeignKeyConstraint('workspace_member_role_organisation_fkey', ['role_id', 'organisation_id'], 'app.role', [
      'id',
      'organisation_id',
    ])
    .execute()
  await db.schema.createIndex('workspace_member_role_id').on('sync.workspace_member').column('role_id').execute()

  // While a deploy rolls out, the version from before keeps serving for a moment, writing only the role column. This
  // fills in the rest from it, and gives an organisation that version makes its built-in roles. The next migration
  // drops it, once no version from before is left.
  const adminActions = sql.lit(`{${ADMIN_ACTIONS.join(',')}}`)
  const memberActions = sql.lit(`{${MEMBER_ACTIONS.join(',')}}`)
  await sql`
    CREATE FUNCTION app.fill_workspace_member_role() RETURNS trigger AS $$
    BEGIN
      IF TG_OP = 'INSERT' AND NEW.role_id IS NOT NULL THEN RETURN NEW; END IF;
      -- This version changes role only beside role_id or role_actions
      IF TG_OP = 'UPDATE' AND (
        NEW.role IS NOT DISTINCT FROM OLD.role
        OR NEW.role_id IS DISTINCT FROM OLD.role_id
        OR NEW.role_actions IS DISTINCT FROM OLD.role_actions
      ) THEN
        RETURN NEW;
      END IF;

      INSERT INTO app.role (organisation_id, built_in, name, actions)
      VALUES
        (NEW.organisation_id, 'admin', 'Admin', ${adminActions}::text[]),
        (NEW.organisation_id, 'member', 'Standard user', ${memberActions}::text[])
      ON CONFLICT (organisation_id, built_in) WHERE built_in IS NOT NULL DO NOTHING;

      SELECT
        role.id,
        CASE WHEN NEW.via_ownership THEN to_jsonb(${adminActions}::text[]) ELSE to_jsonb(role.actions) END,
        CASE WHEN NEW.via_ownership THEN 'workspace' ELSE role.reach END
      INTO NEW.role_id, NEW.role_actions, NEW.role_reach
      FROM app.role role
      WHERE role.organisation_id = NEW.organisation_id AND role.built_in = NEW.role::text;
      RETURN NEW;
    END;
    $$ LANGUAGE plpgsql
  `.execute(db)
  await sql`
    CREATE TRIGGER workspace_member_fill_role
      BEFORE INSERT OR UPDATE OF role ON sync.workspace_member
      FOR EACH ROW EXECUTE FUNCTION app.fill_workspace_member_role()
  `.execute(db)
}

export const down = async (db: Kysely<unknown>) => {
  await sql`DROP TRIGGER workspace_member_fill_role ON sync.workspace_member`.execute(db)
  await sql`DROP FUNCTION app.fill_workspace_member_role()`.execute(db)
  await db.schema
    .alterTable('sync.workspace_member')
    .dropColumn('role_id')
    .dropColumn('role_actions')
    .dropColumn('role_reach')
    .execute()
  await db.schema.dropTable('app.role').execute()
}
