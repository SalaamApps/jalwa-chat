import { UserPreferencePutSchema } from '@jalwa/shared/uploads/tableSchemas'
import type { CrudEntry } from '@jalwa/shared/uploads/UploadBatch'

import setUserPreference from '../../domains/preferences/setUserPreference.ts'
import parseData from '../parseData.ts'
import type { TableHandler, UploadContext } from '../UploadContext.ts'

const write = async (context: UploadContext, entry: CrudEntry) => {
  const parsed = parseData(UserPreferencePutSchema, entry.data)
  await setUserPreference(context.trx, context.actor, {
    id: entry.id,
    updatedAt: parsed.updated_at,
    changes: {
      defaultNotificationLevel: parsed.default_notification_level,
      digest: parsed.digest,
      quietHoursStart: parsed.quiet_hours_start,
      quietHoursEnd: parsed.quiet_hours_end,
      language: parsed.language,
      quickReactions: parsed.quick_reactions,
      groupingGroupIds: parsed.grouping_group_ids,
      chipLabelIds: parsed.chip_label_ids,
      roomSort: parsed.room_sort,
      savedSort: parsed.saved_sort,
      taskSort: parsed.task_sort,
    },
  })
}

const userPreferenceHandler: TableHandler = { put: write, patch: write }

export default userPreferenceHandler
