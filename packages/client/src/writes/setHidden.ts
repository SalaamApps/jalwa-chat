import makeKeyedId from '@jalwa/shared/ids/makeKeyedId'
import type { Kysely } from 'kysely'

import type { Database } from '../schema.ts'

type SetHidden = { userId: string; hiddenUserId: string; isHidden: boolean }

// Hides someone from the person, folding their messages away and muting them, or shows them again
const setHidden = async (db: Kysely<Database>, { userId, hiddenUserId, isHidden }: SetHidden) => {
  if (!isHidden) {
    // By what the row is rather than its id, so a row with any id goes
    await db
      .deleteFrom('hidden_person')
      .where('user_id', '=', userId)
      .where('hidden_user_id', '=', hiddenUserId)
      .execute()
    return
  }
  const id = makeKeyedId('hidden_person', userId, hiddenUserId)
  await db.insertInto('hidden_person').values({ id, user_id: userId, hidden_user_id: hiddenUserId }).execute()
}

export default setHidden
