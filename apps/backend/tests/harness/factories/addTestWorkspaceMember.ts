import { BuiltInRole, MemberStatus, OrganisationRole, WorkspaceRole } from '@jalwa/shared/roles'
import type { Kysely } from 'kysely'

import type { Database } from '../../../src/database/types.ts'
import builtInRoleId from '../../../src/domains/roles/builtInRoleId.ts'
import refreshWorkspaceAccess from '../../../src/domains/workspaces/refreshWorkspaceAccess.ts'
import loadActor from '../../../src/permissions/loadActor.ts'
import createTestUser from './createTestUser.ts'

type AddTestWorkspaceMember = {
  organisationId: string
  workspaceId: string
  role?: WorkspaceRole
  // A built-in role other than the one role names, such as the manager
  builtInRole?: BuiltInRole
  userId?: string
  status?: MemberStatus
  expiresAt?: Date | null
}

/**
 * Puts a person straight into a workspace, skipping invites. Use it to set up a test about something else.
 */
const addTestWorkspaceMember = async (
  db: Kysely<Database>,
  {
    organisationId,
    workspaceId,
    role = WorkspaceRole.member,
    builtInRole = BuiltInRole[role],
    userId,
    status = MemberStatus.active,
    expiresAt = null,
  }: AddTestWorkspaceMember,
) => {
  const user = userId ? { id: userId } : await createTestUser(db)

  await db.transaction().execute(async (trx) => {
    await trx
      .insertInto('sync.organisation_member')
      .values({ organisation_id: organisationId, user_id: user.id, role: OrganisationRole.member, status })
      .onConflict((conflict) => conflict.columns(['organisation_id', 'user_id']).doNothing())
      .execute()

    await trx
      .insertInto('sync.workspace_member')
      .values({
        workspace_id: workspaceId,
        organisation_id: organisationId,
        user_id: user.id,
        role,
        role_id: builtInRoleId(organisationId, builtInRole),
        expires_at: expiresAt,
      })
      .execute()

    await refreshWorkspaceAccess(trx, { workspaceId, userIds: [user.id] })
  })

  return { userId: user.id, actor: await loadActor(db, user.id) }
}

export default addTestWorkspaceMember
