import type { CrudEntry } from '@jalwa/shared/uploads/UploadBatch'

import capClientTime from '../domains/messages/capClientTime.ts'

/**
 * Whether a delete is older than the row it would remove, as when a phone that was offline takes back a reaction its
 * tablet has since set again. A delete names the device's time it was made in `data.deleted_at`, capped at when the
 * backend received it. An older app sends none, and its delete applies.
 */
const isStaleDelete = (entry: CrudEntry, rowTime: Date | null | undefined) => {
  const raw = entry.data?.deleted_at
  if (typeof raw !== 'string' || !rowTime) return false
  const deletedAt = new Date(raw)
  if (Number.isNaN(deletedAt.getTime())) return false
  return rowTime.getTime() > capClientTime(deletedAt, new Date()).getTime()
}

export default isStaleDelete
