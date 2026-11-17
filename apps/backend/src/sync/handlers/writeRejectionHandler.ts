import type { TableHandler } from '../UploadContext.ts'

// Dismissing a rejected write deletes it. Nothing else is written to rejections from a device.
const writeRejectionHandler: TableHandler = {
  delete: async ({ trx, actor }, entry) => {
    await trx
      .deleteFrom('sync.write_rejection')
      .where('id', '=', entry.id)
      .where('user_id', '=', actor.userId)
      .execute()
  },
}

export default writeRejectionHandler
