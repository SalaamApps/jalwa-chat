import type { Actor } from '@jalwa/shared/permissions/Actor'
import type { Transaction } from 'kysely'

import recordAuditEvent from '../../audit/recordAuditEvent.ts'
import type { Database } from '../../database/types.ts'
import removeFromWorkspace from '../members/removeFromWorkspace.ts'
import assertCanDeleteAccount from './assertCanDeleteAccount.ts'
import projectUserProfile from './projectUserProfile.ts'

/**
 * Deletes someone's own email account, once the 30 days after they asked are up (see scheduleAccountDeletion). They
 * leave every organisation and workspace, their linked accounts leave the same rooms, every session ends and their
 * personal data goes. Their name is removed everywhere it was copied, so old messages show "Deleted user". The admin
 * archive keeps what the organisation's retention requires.
 *
 * Refused for a managed account, which belongs to its organisation, and for the last owner of an organisation.
 */
const deleteAccount = async (trx: Transaction<Database>, { userId }: Pick<Actor, 'userId'>) => {
  const memberships = await assertCanDeleteAccount(trx, userId)

  const workspaces = await trx
    .selectFrom('sync.workspace_member')
    .select(['organisation_id', 'workspace_id'])
    .where('user_id', '=', userId)
    .orderBy('workspace_id')
    .forUpdate()
    .execute()

  for (const workspace of workspaces) {
    await removeFromWorkspace(trx, {
      organisationId: workspace.organisation_id,
      workspaceId: workspace.workspace_id,
      userId,
      removedByUserId: userId,
      reason: 'removed',
    })
  }

  await trx.deleteFrom('sync.organisation_member').where('user_id', '=', userId).execute()

  // Copies of their name on rows that stay, such as member rows marked as left and forwarded copies
  await trx.updateTable('sync.room_member').set({ name: null, title: null }).where('user_id', '=', userId).execute()
  await trx
    .updateTable('sync.message_forward')
    .set({ original_author_name: null })
    .where('original_author_user_id', '=', userId)
    .execute()

  for (const table of [
    'sync.room_preference',
    'sync.user_preference',
    'sync.saved_message',
    'sync.unheard_voice_note',
    'sync.scheduled_message',
    'sync.write_rejection',
    'sync.read_cursor',
    'app.mention',
    'app.device',
    'app.digest_sent',
    'app.room_opened',
    'app.support_push_off',
  ] as const) {
    await trx.deleteFrom(table).where('user_id', '=', userId).execute()
  }
  await trx
    .deleteFrom('sync.hidden_person')
    .where((eb) => eb.or([eb('user_id', '=', userId), eb('hidden_user_id', '=', userId)]))
    .execute()
  await trx.deleteFrom('app.password_credential').where('user_id', '=', userId).execute()
  await trx
    .updateTable('app.session')
    .set({ revoked_at: new Date() })
    .where('user_id', '=', userId)
    .where('revoked_at', 'is', null)
    .execute()

  await trx
    .updateTable('app.user')
    .set({
      email: null,
      digest_email: null,
      name: null,
      preferred_name: null,
      title: null,
      deletion_due_at: null,
      deleted_at: new Date(),
      updated_at: new Date(),
    })
    .where('id', '=', userId)
    .execute()
  await projectUserProfile(trx, userId)
  await trx.deleteFrom('sync.pending_invite').where('user_id', '=', userId).execute()

  for (const membership of memberships) {
    await recordAuditEvent(trx, {
      organisationId: membership.organisation_id,
      actorUserId: userId,
      action: 'account.delete',
      subjectType: 'user',
      subjectId: userId,
    })
  }
}

export default deleteAccount
