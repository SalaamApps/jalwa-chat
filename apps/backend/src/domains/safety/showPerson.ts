import type { Actor } from '@jalwa/shared/permissions/Actor'
import type { Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'

// Undoes hiding a person
const showPerson = async (trx: Transaction<Database>, actor: Actor, { hiddenUserId }: { hiddenUserId: string }) => {
  await trx
    .deleteFrom('sync.hidden_person')
    .where('user_id', '=', actor.userId)
    .where('hidden_user_id', '=', hiddenUserId)
    .execute()
}

export default showPerson
