import type { Actor } from '@jalwa/shared/permissions/Actor'
import type { Transaction } from 'kysely'

import recordAuditEvent from '../../audit/recordAuditEvent.ts'
import type { Database, MemberImportRow } from '../../database/types.ts'
import ValidationError from '../../errors/ValidationError.ts'
import { MEMBER_IMPORTS_PER_WORKSPACE } from '../../limits.ts'
import consumeRateLimit from '../../rateLimits/consumeRateLimit.ts'
import enqueue from '../../jobs/enqueue.ts'
import importMembersJob from '../../jobs/kinds/importMembersJob.ts'
import prepareMemberImport from './prepareMemberImport.ts'

/**
 * Starts bringing the people in a CSV into a workspace. Every row is checked first, and a file with any problem is
 * refused whole, naming each line, so the preview and the import never disagree. A job then does it row by row.
 */
const startMemberImport = async (
  trx: Transaction<Database>,
  actor: Actor,
  { workspaceId, csv }: { workspaceId: string; csv: string },
) => {
  const { organisationId, rows } = await prepareMemberImport(trx, actor, { workspaceId, csv })

  const problems = rows.flatMap((row) => row.problems.map((message) => ({ path: `line ${String(row.line)}`, message })))
  if (problems.length > 0) throw new ValidationError(problems)

  // In place of the daily invite limits, which an import does not count towards
  await consumeRateLimit(trx, `member_import:workspace:${workspaceId}`, MEMBER_IMPORTS_PER_WORKSPACE)

  const saved: MemberImportRow[] = rows.map(({ roomCount: _roomCount, problems: _problems, ...row }) => row)
  const memberImport = await trx
    .insertInto('app.member_import')
    .values({
      organisation_id: organisationId,
      workspace_id: workspaceId,
      created_by_user_id: actor.userId,
      rows: JSON.stringify(saved),
    })
    .returning('id')
    .executeTakeFirstOrThrow()

  await enqueue(trx, importMembersJob, { importId: memberImport.id })
  await recordAuditEvent(trx, {
    organisationId,
    workspaceId,
    actorUserId: actor.userId,
    action: 'member.import',
    subjectType: 'member_import',
    subjectId: memberImport.id,
    details: { rows: saved.length },
  })

  return memberImport
}

export default startMemberImport
