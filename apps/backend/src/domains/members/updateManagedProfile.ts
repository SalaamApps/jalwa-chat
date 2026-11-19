import type { Actor } from '@jalwa/shared/permissions/Actor'
import type { Transaction } from 'kysely'

import recordAuditEvent from '../../audit/recordAuditEvent.ts'
import type { Database } from '../../database/types.ts'
import writeProfile, { type UpdateProfilePayload } from '../accounts/writeProfile.ts'
import findManagedAccountOrFail from './findManagedAccountOrFail.ts'

type UpdateManagedProfile = UpdateProfilePayload & {
  organisationId: string
  userId: string
}

// Changes the name, preferred name or title of a managed account. An admin of any workspace the account is in may.
const updateManagedProfile = async (
  trx: Transaction<Database>,
  actor: Actor,
  { organisationId, userId, ...changes }: UpdateManagedProfile,
) => {
  await findManagedAccountOrFail(trx, actor, { organisationId, userId })

  await writeProfile(trx, userId, changes)

  await recordAuditEvent(trx, {
    organisationId,
    actorUserId: actor.userId,
    action: 'member.update_profile',
    subjectType: 'user',
    subjectId: userId,
  })
}

export default updateManagedProfile
