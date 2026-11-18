import { hash } from '@node-rs/argon2'
import type { Actor } from '@jalwa/shared/permissions/Actor'
import { WorkspaceRole } from '@jalwa/shared/roles'
import type { Transaction } from 'kysely'

import recordAuditEvent from '../../audit/recordAuditEvent.ts'
import isUniqueViolation from '../../database/isUniqueViolation.ts'
import type { Database } from '../../database/types.ts'
import NotFoundError from '../../errors/NotFoundError.ts'
import UsernameTakenError from '../../errors/UsernameTakenError.ts'
import assertCan from '../../permissions/assertCan.ts'
import generateManagedPassword from '../accounts/generateManagedPassword.ts'
import normaliseUsername from '../accounts/normaliseUsername.ts'
import joinWorkspace from './joinWorkspace.ts'
import projectUserProfile from '../accounts/projectUserProfile.ts'

type CreateManagedAccount = {
  workspaceId: string
  name: string
  username: string
  roomIds?: string[]
}

/**
 * Makes an account for someone with no email address. It belongs to the organisation, signs in with the
 * organisation's handle, a username and a password, and joins the workspace as a member. Returns the password once,
 * for the sign-in slip. Only its hash is stored.
 */
const createManagedAccount = async (
  trx: Transaction<Database>,
  actor: Actor,
  { workspaceId, name, username, roomIds = [] }: CreateManagedAccount,
) => {
  const workspace = await trx
    .selectFrom('app.workspace')
    .innerJoin('app.organisation', 'app.organisation.id', 'app.workspace.organisation_id')
    .select(['app.workspace.id', 'app.workspace.organisation_id', 'app.organisation.handle'])
    .where('app.workspace.id', '=', workspaceId)
    .where('app.workspace.deleted_at', 'is', null)
    .executeTakeFirst()
  if (!workspace) throw new NotFoundError('workspace')

  const organisationId = workspace.organisation_id
  assertCan(actor, 'member.manage_accounts', { type: 'workspace', organisationId, workspaceId })

  const normalisedUsername = normaliseUsername(username)
  const usernameInUse = await trx
    .selectFrom('sync.organisation_member')
    .select('id')
    .where('organisation_id', '=', organisationId)
    .where('username', '=', normalisedUsername)
    .executeTakeFirst()
  if (usernameInUse) throw new UsernameTakenError()

  const user = await trx.insertInto('app.user').values({ name }).returning('id').executeTakeFirstOrThrow()
  await projectUserProfile(trx, user.id)

  const password = generateManagedPassword()
  await trx
    .insertInto('app.password_credential')
    .values({ user_id: user.id, password_hash: await hash(password) })
    .execute()

  await joinWorkspace(trx, {
    organisationId,
    workspaceId,
    userId: user.id,
    role: WorkspaceRole.member,
    expiresAt: null,
    roomIds,
    addedByUserId: actor.userId,
  })

  // joinWorkspace adds the organisation membership. This marks it as managed and gives it the username.
  await trx
    .updateTable('sync.organisation_member')
    .set({ managed: true, username: normalisedUsername })
    .where('organisation_id', '=', organisationId)
    .where('user_id', '=', user.id)
    .execute()
    .catch((error: unknown) => {
      // Two admins can choose the same username at once, and both pass the check above
      if (isUniqueViolation(error, 'organisation_member_username_unique')) throw new UsernameTakenError()
      throw error
    })

  await recordAuditEvent(trx, {
    organisationId,
    workspaceId,
    actorUserId: actor.userId,
    action: 'member.create_managed_account',
    subjectType: 'user',
    subjectId: user.id,
  })

  return { userId: user.id, slip: { organisation: workspace.handle, username: normalisedUsername, password } }
}

export default createManagedAccount
