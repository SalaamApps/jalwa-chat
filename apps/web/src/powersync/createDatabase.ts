import schema from '@jalwa/client/schema'
import toUploadBatch from '@jalwa/client/toUploadBatch'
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

  // Sends the queue one local transaction a request, so each is applied whole and leaves the queue once it is sent. A
  // refused write comes back as a write_rejection row, so the request succeeds either way. A failed request throws,
  // and PowerSync sends that transaction again later.
  uploadData: async (db) => {
    const clientId = await db.getClientId()
    for (let transaction = await db.getNextCrudTransaction(); transaction; ) {
      const result = await request<UploadResult>('/sync/upload', {
        method: 'POST',
        body: toUploadBatch(transaction.crud, clientId),
      })
      if (result.rejected > 0) console.warn('[SYNC] Some writes were refused', result)
      await transaction.complete()
      transaction = await db.getNextCrudTransaction()
    }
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
