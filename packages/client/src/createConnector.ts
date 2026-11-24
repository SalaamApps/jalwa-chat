import type { PowerSyncBackendConnector } from '@powersync/common'

import takeUploadBatch from './takeUploadBatch.ts'

type SyncToken = { token: string; expiresAt: string; powerSyncUrl: string | null }
type UploadResult = { applied: number; rejected: number; parked: number }

// The app's signed-in call to the backend: resolves to the parsed JSON and throws when the backend refuses
type Request = <Result>(path: string, options?: { method?: 'POST'; body?: unknown }) => Promise<Result>

/**
 * How PowerSync reaches the backend for one signed-in person: a short-lived token to sync with, and where to send the
 * device's local writes. Each app passes its own signed-in request.
 */
const createConnector = (request: Request): PowerSyncBackendConnector => ({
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
})

export default createConnector
