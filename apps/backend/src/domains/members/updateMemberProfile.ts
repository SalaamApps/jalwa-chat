import type { Actor } from '@jalwa/shared/permissions/Actor'
import can from '@jalwa/shared/permissions/can'
import { getOrganisationRolesAllowing } from '@jalwa/shared/permissions/getRolesAllowing'
import type { Transaction } from 'kysely'

import recordAuditEvent from '../../audit/recordAuditEvent.ts'
import type { Database } from '../../database/types.ts'
import ForbiddenError from '../../errors/ForbiddenError.ts'
import NotFoundError from '../../errors/NotFoundError.ts'
import OtherOrganisationError from '../../errors/OtherOrganisationError.ts'
import writeProfile, { type UpdateProfilePayload } from '../accounts/writeProfile.ts'
import updateManagedProfile from './updateManagedProfile.ts'

type UpdateMemberProfile = UpdateProfilePayload & {
  organisationId: string
  userId: string
}

/**
 * Changes the name, preferred name or title of someone in the organisation, so admins can follow its naming
 * conventions. An admin of any workspace they are in may, and only an owner renames an owner. A name is the person's own across organisations, so an
 * account with an email that is in another organisation too is left to its owner.
 */
const updateMemberProfile = async (
  trx: Transaction<Database>,
  actor: Actor,
  { organisationId, userId, ...changes }: UpdateMemberProfile,
) => {
  const member = await trx
    .selectFrom('sync.organisation_member')
    .select(['managed', 'role'])
    .where('organisation_id', '=', organisationId)
    .where('user_id', '=', userId)
    .executeTakeFirst()
  if (!member) throw new NotFoundError('account')
  if (member.managed) return updateManagedProfile(trx, actor, { organisationId, userId, ...changes })

  const workspaces = await trx
    .selectFrom('sync.workspace_member')
    .select('workspace_id')
    .where('organisation_id', '=', organisationId)
    .where('user_id', '=', userId)
    .execute()
  const mayManage = workspaces.some((workspace) =>
    can(actor, 'member.manage_accounts', { type: 'workspace', organisationId, workspaceId: workspace.workspace_id }),
  )
  if (!mayManage) throw new ForbiddenError()
  // A workspace admin runs only their workspaces, so the organisation's owners stay in charge of their own names
  const isOwner = getOrganisationRolesAllowing('organisation.manage_owners').includes(member.role)
  if (isOwner && !can(actor, 'organisation.manage_owners', { type: 'organisation', organisationId })) {
    throw new ForbiddenError()
  }

  const elsewhere = await trx
    .selectFrom('sync.organisation_member')
    .select('id')
    .where('user_id', '=', userId)
    .where('organisation_id', '!=', organisationId)
    .executeTakeFirst()
  if (elsewhere) throw new OtherOrganisationError()

  await writeProfile(trx, userId, changes)

  await recordAuditEvent(trx, {
    organisationId,
    actorUserId: actor.userId,
    action: 'member.update_profile',
    subjectType: 'user',
    subjectId: userId,
  })
}

export default updateMemberProfile
