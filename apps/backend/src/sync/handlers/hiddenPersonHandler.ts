import { HiddenPersonPutSchema } from '@jalwa/shared/uploads/tableSchemas'

import hidePerson from '../../domains/safety/hidePerson.ts'
import showPerson from '../../domains/safety/showPerson.ts'
import isStaleDelete from '../isStaleDelete.ts'
import parseData from '../parseData.ts'
import type { TableHandler } from '../UploadContext.ts'

const hiddenPersonHandler: TableHandler = {
  put: async ({ trx, actor }, entry) => {
    const data = parseData(HiddenPersonPutSchema, entry.data)
    await hidePerson(trx, actor, { id: entry.id, hiddenUserId: data.hidden_user_id })
  },

  delete: async ({ trx, actor }, entry) => {
    const row = await trx
      .selectFrom('sync.hidden_person')
      .select(['hidden_user_id', 'created_at'])
      .where('id', '=', entry.id)
      .where('user_id', '=', actor.userId)
      .executeTakeFirst()
    if (row && !isStaleDelete(entry, row.created_at)) await showPerson(trx, actor, { hiddenUserId: row.hidden_user_id })
  },
}

export default hiddenPersonHandler
