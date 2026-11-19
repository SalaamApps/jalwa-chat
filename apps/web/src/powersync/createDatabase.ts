import { CURRENT_UPLOAD_SCHEMA_VERSION } from '@jalwa/shared/uploads/uploadSchemaVersion'
import { PowerSyncDatabase, type PowerSyncBackendConnector } from '@powersync/web'

import schema from './schema.ts'
import toUploadData from './toUploadData.ts'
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

    const result = await request<UploadResult>('/sync/upload', {
      method: 'POST',
      body: {
        schema_version: CURRENT_UPLOAD_SCHEMA_VERSION,
        client_id: await db.getClientId(),
        crud: batch.crud.map((entry) => ({
          op_id: entry.clientId,
          op: entry.op,
          type: entry.table,
          id: entry.id,
          tx_id: entry.transactionId,
          data: toUploadData(entry.table, entry.opData),
        })),
      },
    })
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
