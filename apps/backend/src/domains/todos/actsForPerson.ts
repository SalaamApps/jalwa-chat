import type { Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'
import isMainAccountOf from './isMainAccountOf.ts'

// Whether someone acts for a person on their tasks: they are the person, or the person's main account
const actsForPerson = async (
  trx: Transaction<Database>,
  actorUserId: string,
  { userId, workspaceId }: { userId: string; workspaceId: string },
): Promise<boolean> =>
  actorUserId === userId || isMainAccountOf(trx, actorUserId, { linkedUserId: userId, workspaceId })

export default actsForPerson
