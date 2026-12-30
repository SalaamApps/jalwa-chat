import type { PowerSyncBackendConnector, PowerSyncCredentials } from '@powersync/common'

import takeUploadBatch from './takeUploadBatch.ts'

type SyncToken = { token: string; expiresAt: string; powerSyncUrl: string | null }
type UploadResult = { applied: number; rejected: number; parked: number }

// The app's signed-in call to the backend: resolves to the parsed JSON and throws when the backend refuses
type Request = <Result>(path: string, options?: { method?: 'POST'; body?: unknown }) => Promise<Result>

// How long a token is given again after it was fetched. Timed on the phone's own clock, which can be wrong, rather
// than by the token's expiry. Keep well under the backend's POWERSYNC_TOKEN_LIFETIME_SECONDS, as PowerSync asks for
// the next token shortly before the current one runs out and must not be handed the one it is replacing
export const SYNC_TOKEN_REUSE_MS = 2 * 60 * 1000 // 2 mins

/**
 * How PowerSync reaches the backend for one signed-in person: a short-lived token to sync with, and where to send the
 * device's local writes. Each app passes its own signed-in request.
 *
 * A token is given again for a while after it was fetched, and a request under way is shared, so asking for one
 * before connecting, as while the database opens, or connecting again soon after costs no second request.
 */
const createConnector = (request: Request, { now = Date.now } = {}): PowerSyncBackendConnector => {
  let latest: { credentials: Promise<PowerSyncCredentials>; fetchedAt: number } | null = null

  const fetchToken = async () => {
    const { token, powerSyncUrl } = await request<SyncToken>('/sync/token')
    if (!powerSyncUrl) throw new Error('The backend has no POWERSYNC_URL set.')
    return { endpoint: powerSyncUrl, token }
  }

  // A clock set back makes the age negative, which says nothing about the token's
  const isFresh = (fetchedAt: number) => {
    const age = now() - fetchedAt
    return age >= 0 && age < SYNC_TOKEN_REUSE_MS
  }

  return {
    fetchCredentials: async () => {
      if (!latest || !isFresh(latest.fetchedAt)) {
        const fetching = { credentials: fetchToken(), fetchedAt: now() }
        latest = fetching
        // A failure is never given again, so the next call asks afresh
        fetching.credentials.catch(() => {
          if (latest === fetching) latest = null
        })
      }
      return latest.credentials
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
}

export default createConnector
