import type { Actor } from '@jalwa/shared/permissions/Actor'
import type { Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'
import CannotRemoveOwnerError from '../../errors/CannotRemoveOwnerError.ts'
import NotFoundError from '../../errors/NotFoundError.ts'
import assertReachesPerson from '../../permissions/assertReachesPerson.ts'
import assertCan from '../../permissions/assertCan.ts'
import removeFromWorkspace from './removeFromWorkspace.ts'

type RemoveWorkspaceMember = {
  workspaceId: string
  userId: string
}

// An admin takes a person out of a workspace. Owners are in every workspace, so they cannot be removed from one.
const removeWorkspaceMember = async (
  trx: Transaction<Database>,
  actor: Actor,
  { workspaceId, userId }: RemoveWorkspaceMember,
) => {
  const member = await trx
    .selectFrom('sync.workspace_member')
    .select(['organisation_id', 'via_ownership'])
    .where('workspace_id', '=', workspaceId)
    .where('user_id', '=', userId)
    .forUpdate()
    .executeTakeFirst()
  if (!member) throw new NotFoundError('member')

  const organisationId = member.organisation_id
  assertCan(actor, 'member.remove', { type: 'workspace', organisationId, workspaceId })
  await assertReachesPerson(trx, actor, { organisationId, workspaceId, userId })
  if (member.via_ownership) throw new CannotRemoveOwnerError()

  await removeFromWorkspace(trx, {
    organisationId,
    workspaceId,
    userId,
    removedByUserId: actor.userId,
    reason: 'removed',
  })
}

export default removeWorkspaceMember
