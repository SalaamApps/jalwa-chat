import { type UploadBatch, UPLOAD_BATCH_MAX_BYTES, UPLOAD_BATCH_MAX_ENTRIES } from '@jalwa/shared/uploads/UploadBatch'
import { CURRENT_UPLOAD_SCHEMA_VERSION } from '@jalwa/shared/uploads/uploadSchemaVersion'
import type { CommonPowerSyncDatabase, CrudTransaction } from '@powersync/common'

import toUploadBatch from './toUploadBatch.ts'

// Room left in a request for its schema_version and client_id
const ENVELOPE_BYTES = 64 * 1024

type Queue = Pick<CommonPowerSyncDatabase, 'getClientId' | 'getCrudTransactions'>

/**
 * The next request's worth of the device's queue of local writes: whole transactions, oldest first, up to the
 * backend's limits on entries and bytes, so the backend applies each transaction whole. Call complete once the request
 * succeeds, which takes them off the queue. Null when nothing waits.
 *
 * @example
 * const batch = await takeUploadBatch(db)
 * if (batch) {
 *   await post('/sync/upload', batch.body)
 *   await batch.complete()
 * }
 */
const takeUploadBatch = async (db: Queue) => {
  const clientId = await db.getClientId()
  const encoder = new TextEncoder()
  const entries: UploadBatch['crud'] = []
  let bytes = 0
  let last: CrudTransaction | null = null

  for await (const transaction of db.getCrudTransactions()) {
    const converted = toUploadBatch(transaction.crud, clientId).crud
    const transactionBytes = encoder.encode(JSON.stringify(converted)).length
    const isFull =
      entries.length + converted.length > UPLOAD_BATCH_MAX_ENTRIES ||
      bytes + transactionBytes > UPLOAD_BATCH_MAX_BYTES - ENVELOPE_BYTES
    // shortcut: a first transaction over the limits goes anyway, as it cannot be split, and the backend refuses it, so
    // the queue waits behind it. Today a transaction is a message with at most 10 files and a poll or task, far under
    // them; park it locally if a larger one ever exists.
    if (last && isFull) break
    entries.push(...converted)
    bytes += transactionBytes
    last = transaction
  }

  if (!last) return null
  const lastTransaction = last
  return {
    body: { schema_version: CURRENT_UPLOAD_SCHEMA_VERSION, client_id: clientId, crud: entries } satisfies UploadBatch,
    complete: () => lastTransaction.complete(),
  }
}

export default takeUploadBatch
