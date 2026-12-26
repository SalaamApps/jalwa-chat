import { LabelAppliesTo } from '@jalwa/shared/labels'
import type { Actor } from '@jalwa/shared/permissions/Actor'
import { MemberStatus, WorkspaceRole } from '@jalwa/shared/roles'
import type { Transaction } from 'kysely'

import recordAuditEvent from '../../audit/recordAuditEvent.ts'
import type { Database } from '../../database/types.ts'
import MainAccountUnavailableError from '../../errors/MainAccountUnavailableError.ts'
import NotFoundError from '../../errors/NotFoundError.ts'
import assertReachesPerson from '../../permissions/assertReachesPerson.ts'
import assertCan from '../../permissions/assertCan.ts'
import findApplicableLabelsOrFail from '../labels/findApplicableLabelsOrFail.ts'
import joinWorkspace from './joinWorkspace.ts'
import linkAccount from './linkAccount.ts'

type AddManagedAccountToWorkspace = {
  workspaceId: string
  userId: string
  // One it's in already. The link to whoever looks after it comes from here.
  fromWorkspaceId: string
  // Rooms and people labels to give it here, as an import line carries them
  roomIds?: string[]
  labelIds?: string[]
}

/**
 * Puts a managed account in another workspace of its organisation, with the same username and password. Someone with
 * their own email is invited instead. Takes the right to manage accounts in both workspaces, so nobody can bring in an
 * account they can't already see.
 *
 * A linked account is never in a room without its main account, so the main account joins the workspace too if it
 * isn't in it, and the link is made there in the same transaction.
 */
const addManagedAccountToWorkspace = async (
  trx: Transaction<Database>,
  actor: Actor,
  { workspaceId, userId, fromWorkspaceId, roomIds = [], labelIds = [] }: AddManagedAccountToWorkspace,
) => {
  const workspace = await trx
    .selectFrom('app.workspace')
    .select('organisation_id')
    .where('id', '=', workspaceId)
    .where('deleted_at', 'is', null)
    .executeTakeFirst()
  if (!workspace) throw new NotFoundError('workspace')

  const organisationId = workspace.organisation_id
  assertCan(actor, 'member.manage_accounts', { type: 'workspace', organisationId, workspaceId })
  assertCan(actor, 'member.manage_accounts', { type: 'workspace', organisationId, workspaceId: fromWorkspaceId })
  if (labelIds.length > 0) assertCan(actor, 'label.manage', { type: 'workspace', organisationId, workspaceId })
  await assertReachesPerson(trx, actor, { organisationId, workspaceId: fromWorkspaceId, userId })
  const labels = await findApplicableLabelsOrFail(trx, {
    organisationId,
    workspaceId,
    appliesTo: LabelAppliesTo.people,
    labelIds,
  })

  // Locked, so the link can't change in between
  const account = await trx
    .selectFrom('sync.workspace_member')
    .innerJoin('sync.organisation_member', (on) =>
      on
        .onRef('sync.organisation_member.user_id', '=', 'sync.workspace_member.user_id')
        .onRef('sync.organisation_member.organisation_id', '=', 'sync.workspace_member.organisation_id'),
    )
    .select(['sync.workspace_member.linked_to_user_id', 'sync.workspace_member.expires_at'])
    .where('sync.workspace_member.workspace_id', '=', fromWorkspaceId)
    .where('sync.workspace_member.user_id', '=', userId)
    .where('sync.workspace_member.organisation_id', '=', organisationId)
    .where('sync.organisation_member.managed', '=', true)
    .forUpdate()
    .executeTakeFirst()
  if (!account) throw new NotFoundError('account')

  // A guest stays one, until the same day
  const join = (joiningUserId: string, expiresAt: Date | null, joiningRoomIds: string[]) =>
    joinWorkspace(trx, {
      organisationId,
      workspaceId,
      userId: joiningUserId,
      role: WorkspaceRole.member,
      expiresAt,
      roomIds: joiningRoomIds,
      addedByUserId: actor.userId,
    })

  const mainUserId = account.linked_to_user_id

  // The same request can arrive twice
  const existing = await trx
    .selectFrom('sync.workspace_member')
    .select('linked_to_user_id')
    .where('workspace_id', '=', workspaceId)
    .where('user_id', '=', userId)
    .executeTakeFirst()
  if (existing && existing.linked_to_user_id === mainUserId) return

  const mainMemberships = mainUserId
    ? await findMainMemberships(trx, { organisationId, mainUserId, workspaceIds: [workspaceId, fromWorkspaceId] })
    : []
  // A link outlives its main account leaving, which keeps the linked account out of every room. Adding it without the
  // link would let it into rooms here alone
  if (mainUserId && mainMemberships.length === 0) throw new MainAccountUnavailableError()

  // Labels go on first, so the member rows joining makes carry them and the rooms they fill come with it
  if (labels.length > 0) {
    await trx
      .insertInto('app.person_label')
      .values(labels.map((label) => ({ organisation_id: organisationId, user_id: userId, label_id: label.id })))
      .onConflict((conflict) => conflict.columns(['label_id', 'user_id']).doNothing())
      .execute()
  }

  await join(userId, account.expires_at, roomIds)

  const isMainHere = mainMemberships.some((membership) => membership.workspace_id === workspaceId)
  if (mainUserId) {
    if (!isMainHere) await join(mainUserId, mainMemberships[0]?.expires_at ?? null, [])
    await linkAccount(trx, actor, { workspaceId, linkedUserId: userId, mainUserId })
  }

  await recordAuditEvent(trx, {
    organisationId,
    workspaceId,
    actorUserId: actor.userId,
    action: 'member.add_managed_account',
    subjectType: 'user',
    subjectId: userId,
    details: {
      fromWorkspaceId,
      addedMainUserId: isMainHere ? null : mainUserId,
      roomCount: roomIds.length,
      labelIds: labels.map((label) => label.id),
    },
  })
}

export default addManagedAccountToWorkspace

// Where the main account is, of these workspaces. None while it is suspended, nor where its time as a guest is up
const findMainMemberships = async (
  trx: Transaction<Database>,
  { organisationId, mainUserId, workspaceIds }: { organisationId: string; mainUserId: string; workspaceIds: string[] },
) => {
  // Locked before the memberships are read, so adding a brother and sister at once brings their parent in once
  const main = await trx
    .selectFrom('sync.organisation_member')
    .select('status')
    .where('organisation_id', '=', organisationId)
    .where('user_id', '=', mainUserId)
    .forUpdate()
    .executeTakeFirst()
  if (main?.status !== MemberStatus.active) return []

  return trx
    .selectFrom('sync.workspace_member')
    .select(['workspace_id', 'expires_at'])
    .where('user_id', '=', mainUserId)
    .where('workspace_id', 'in', workspaceIds)
    .where((eb) => eb.or([eb('expires_at', 'is', null), eb('expires_at', '>', new Date())]))
    .execute()
}
