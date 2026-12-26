import type { Actor } from '@jalwa/shared/permissions/Actor'

import type { DatabaseExecutor } from '../database/DatabaseExecutor.ts'
import NotFoundError from '../errors/NotFoundError.ts'
import reachesPerson from './reachesPerson.ts'

// Throws as if the person weren't there unless the actor's role reaches them
const assertReachesPerson = async (
  db: DatabaseExecutor,
  actor: Actor,
  target: { organisationId: string; workspaceId: string; userId: string },
) => {
  if (!(await reachesPerson(db, actor, target))) throw new NotFoundError('member')
}

export default assertReachesPerson
