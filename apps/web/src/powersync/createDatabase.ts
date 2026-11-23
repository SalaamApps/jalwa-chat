import schema from '@jalwa/client/schema'
import toUploadBatches from '@jalwa/client/toUploadBatches'
import { PowerSyncDatabase, type PowerSyncBackendConnector } from '@powersync/web'

import request from '../api/request.ts'

type SyncToken = { token: string; expiresAt: string; powerSyncUrl: string | null }
type UploadResult = { applied: number; rejected: number; parked: number }

const connector: PowerSyncBackendConnector = {
  fetchCredentials: async () => {
    const { token, powerSyncUrl } = await request<SyncToken>('/sync/token')
    if (!powerSyncUrl) throw new Error('The backend has no POWERSYNC_URL set.')
    return { endpoint: powerSyncUrl, token }
  },

  // Sends the queue in batches. A refused write comes back as a write_rejection row, so the batch completes either way.
  // A failed request throws, and PowerSync sends the batch again later.
  uploadData: async (db) => {
    const batch = await db.getCrudBatch(1000)
    if (!batch) return

    // In order, since a later write can depend on an earlier one. A retry sends them all again, which the backend
    // applies once.
    for (const body of toUploadBatches(batch.crud, await db.getClientId())) {
      const result = await request<UploadResult>('/sync/upload', { method: 'POST', body })
      if (result.rejected > 0) console.warn('[SYNC] Some writes were refused', result)
    }

    await batch.complete()
  },
}

// One local database per account, so signing in as someone else starts from nothing
const createDatabase = (userId: string) => {
  const db = new PowerSyncDatabase({
    schema,
    database: { dbFilename: `jalwa-${userId}.sqlite` },
  })
  void db.connect(connector)
  return db
}

export default createDatabase
