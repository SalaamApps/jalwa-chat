import { UPLOAD_BATCH_MAX_BYTES, UPLOAD_BATCH_MAX_ENTRIES } from '@jalwa/shared/uploads/UploadBatch'
import type { CommonPowerSyncDatabase, CrudEntry, CrudTransaction } from '@powersync/common'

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
  const writes: CrudEntry[] = []
  let bytes = 0
  let last: CrudTransaction | null = null

  for await (const transaction of db.getCrudTransactions()) {
    const transactionBytes = new TextEncoder().encode(
      JSON.stringify(toUploadBatch(transaction.crud, clientId).crud),
    ).length
    const isFull =
      writes.length + transaction.crud.length > UPLOAD_BATCH_MAX_ENTRIES ||
      bytes + transactionBytes > UPLOAD_BATCH_MAX_BYTES - ENVELOPE_BYTES
    // A first transaction goes whatever its size, as it cannot be split
    if (last && isFull) break
    writes.push(...transaction.crud)
    bytes += transactionBytes
    last = transaction
  }

  if (!last) return null
  const lastTransaction = last
  return { body: toUploadBatch(writes, clientId), complete: () => lastTransaction.complete() }
}

export default takeUploadBatch
