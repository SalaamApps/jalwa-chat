import type { Actor } from '@jalwa/shared/permissions/Actor'

import type { DatabaseExecutor } from '../database/DatabaseExecutor.ts'
import reachedUserIds from './reachedUserIds.ts'

type ReachesPerson = {
  organisationId: string
  workspaceId: string
  userId: string
}

// Whether the actor's workspace role reaches the person, for actions on one person
const reachesPerson = async (db: DatabaseExecutor, actor: Actor, target: ReachesPerson): Promise<boolean> => {
  const reached = reachedUserIds(db, actor, target)
  if (!reached) return true

  const found = await db
    .selectFrom(reached.as('reached'))
    .select('reached.user_id')
    .where('reached.user_id', '=', target.userId)
    .executeTakeFirst()
  return found !== undefined
}

export default reachesPerson
