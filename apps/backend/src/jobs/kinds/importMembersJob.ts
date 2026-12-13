import { RoomHistory } from '@jalwa/shared/rooms'
import { type Kysely, sql } from 'kysely'
import { z } from 'zod'

import type { Database, MemberImportResult } from '../../database/types.ts'
import addManagedAccountToWorkspace from '../../domains/members/addManagedAccountToWorkspace.ts'
import createManagedAccount from '../../domains/members/createManagedAccount.ts'
import inviteMember from '../../domains/members/inviteMember.ts'
import linkAccount from '../../domains/members/linkAccount.ts'
import startBulkChange from '../../domains/members/startBulkChange.ts'
import AppError from '../../errors/AppError.ts'
import loadActor from '../../permissions/loadActor.ts'
import defineJobKind from '../JobKind.ts'

/**
 * Brings the people of a member import into its workspace: invites, new managed accounts, and managed accounts already
 * in another workspace, each linked to whoever looks after it. One row per transaction, so nothing holds the workspace
 * and a person's rooms are granted with theirs alone. Each row's result is saved with it, so a run that stops picks up
 * at the next row. A row refused, such as a username taken since the preview or a daily invite limit reached, is
 * recorded with why and the rest carry on. Each row acts as the admin who started the import, as they can act now.
 */
const importMembersJob = defineJobKind({
  name: 'import_members',
  lane: 'bulk',
  schema: z.object({ importId: z.uuid() }),
  maxAttempts: 5,
  alertOnFailure: true,
  leaseMs: 60 * 60 * 1000, // 1 hour
  backoffMs: (attempts) => attempts * 60 * 1000, // 1 min, 2, 3...
  run: async ({ db, linkUrl = null }, { importId }) => {
    const memberImport = await db
      .selectFrom('app.member_import')
      .selectAll()
      .where('id', '=', importId)
      .where('finished_at', 'is', null)
      .executeTakeFirst()
    if (!memberImport) return

    const recordResult = (executor: Kysely<Database>, result: MemberImportResult) =>
      executor
        .updateTable('app.member_import')
        .set({ results: sql<string>`results || ${JSON.stringify([result])}::jsonb` })
        .where('id', '=', importId)
        .execute()

    for (const row of memberImport.rows.slice(memberImport.results.length)) {
      try {
        // The row and its result commit together, so a run that stops never does a row twice
        await db.transaction().execute(async (trx) => {
          const actor = await loadActor(trx, memberImport.created_by_user_id)
          if (row.email) {
            const invite = await inviteMember(trx, actor, {
              workspaceId: memberImport.workspace_id,
              email: row.email,
              role: row.role,
              memberExpiresAt: row.memberExpiresAt ? new Date(row.memberExpiresAt) : null,
              roomIds: row.roomIds,
              labelIds: row.labelIds,
              countTowardsDailyLimits: false,
              linkUrl,
            })
            await recordResult(trx, { line: row.line, ok: true, inviteId: invite.id })
          } else if (row.existingUserId && row.fromWorkspaceId) {
            const workspaceId = memberImport.workspace_id
            const userId = row.existingUserId
            await addManagedAccountToWorkspace(trx, actor, {
              workspaceId,
              userId,
              fromWorkspaceId: row.fromWorkspaceId,
            })
            if (row.lookedAfterByUserId) {
              await linkAccount(trx, actor, { workspaceId, linkedUserId: userId, mainUserId: row.lookedAfterByUserId })
            }
            if (row.labelIds.length > 0 || row.roomIds.length > 0) {
              await startBulkChange(trx, actor, {
                workspaceId,
                userIds: [userId],
                addLabelIds: row.labelIds,
                removeLabelIds: [],
                addRoomIds: row.roomIds,
                removeRoomIds: [],
                roomHistory: RoomHistory.full,
              })
            }
            await recordResult(trx, { line: row.line, ok: true, userId, isExisting: true, slip: null })
          } else {
            const account = await createManagedAccount(trx, actor, {
              workspaceId: memberImport.workspace_id,
              name: row.name,
              username: row.username ?? '',
              roomIds: row.roomIds,
              labelIds: row.labelIds,
            })
            if (row.lookedAfterByUserId) {
              await linkAccount(trx, actor, {
                workspaceId: memberImport.workspace_id,
                linkedUserId: account.userId,
                mainUserId: row.lookedAfterByUserId,
              })
            }
            await recordResult(trx, { line: row.line, ok: true, userId: account.userId, slip: account.slip })
          }
        })
      } catch (error) {
        if (!(error instanceof AppError)) throw error
        await recordResult(db, { line: row.line, ok: false, code: error.code, message: error.message })
      }
    }

    await db.updateTable('app.member_import').set({ finished_at: new Date() }).where('id', '=', importId).execute()
  },
})

export default importMembersJob
