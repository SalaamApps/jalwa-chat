import schema from '@jalwa/client/schema'
import takeUploadBatch from '@jalwa/client/takeUploadBatch'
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

  // Sends the queue in whole local transactions, many a request, and PowerSync calls again while more wait. A refused
  // write comes back as a write_rejection row, so the request succeeds either way. A failed request throws, and
  // PowerSync sends the same transactions again later, which the backend applies once.
  uploadData: async (db) => {
    const batch = await takeUploadBatch(db)
    if (!batch) return
    const result = await request<UploadResult>('/sync/upload', { method: 'POST', body: batch.body })
    if (result.rejected > 0) console.warn('[SYNC] Some writes were refused', result)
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
