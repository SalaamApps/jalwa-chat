import type { DatabaseExecutor } from '../../database/DatabaseExecutor.ts'

// The invites someone can accept: sent to their address, not accepted, withdrawn or expired
const findPendingInvites = async (db: DatabaseExecutor, email: string) =>
  db
    .selectFrom('app.invite')
    .innerJoin('app.workspace', 'app.workspace.id', 'app.invite.workspace_id')
    .innerJoin('app.organisation', 'app.organisation.id', 'app.invite.organisation_id')
    .select([
      'app.invite.id',
      'app.invite.role',
      'app.invite.member_expires_at',
      'app.invite.expires_at',
      'app.workspace.id as workspace_id',
      'app.workspace.name as workspace_name',
      'app.organisation.id as organisation_id',
      'app.organisation.name as organisation_name',
    ])
    .where('app.invite.email', '=', email)
    .where('app.invite.accepted_at', 'is', null)
    .where('app.invite.revoked_at', 'is', null)
    .where('app.invite.expires_at', '>', new Date())
    .where('app.workspace.deleted_at', 'is', null)
    .orderBy('app.invite.created_at', 'desc')
    .execute()

export default findPendingInvites
