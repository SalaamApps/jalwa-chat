import { type UploadBatch, UPLOAD_BATCH_MAX_BYTES, UploadOperation } from '@jalwa/shared/uploads/UploadBatch'
import { CURRENT_UPLOAD_SCHEMA_VERSION } from '@jalwa/shared/uploads/uploadSchemaVersion'
import { type CrudEntry, UpdateType } from '@powersync/common'

import toUploadData from './toUploadData.ts'

type LocalWrite = Pick<CrudEntry, 'clientId' | 'op' | 'table' | 'id' | 'transactionId' | 'opData'>

const OPERATIONS: Record<UpdateType, UploadOperation> = {
  [UpdateType.PUT]: UploadOperation.put,
  [UpdateType.PATCH]: UploadOperation.patch,
  [UpdateType.DELETE]: UploadOperation.delete,
}

// Room left in a request for its schema_version and client_id
const ENVELOPE_BYTES = 1024

/**
 * The bodies of `POST /sync/upload` for the device's queue of local writes, with each row's columns turned back into
 * the shapes the backend checks. A queue over the backend's size limit, as after a long time offline, goes in several
 * requests, sent in order. A local transaction is never split, since the backend applies it whole.
 */
const toUploadBatches = (crud: LocalWrite[], clientId: string): UploadBatch[] => {
  // The writes of each local transaction together. A write outside one stands alone.
  const transactions: { entries: UploadBatch['crud']; bytes: number }[] = []
  let lastTransactionId: number | undefined
  for (const write of crud) {
    const entry = {
      op_id: write.clientId,
      op: OPERATIONS[write.op],
      type: write.table,
      id: write.id,
      tx_id: write.transactionId,
      data: toUploadData(write.table, write.opData),
    }
    const bytes = new TextEncoder().encode(JSON.stringify(entry)).length
    const current = transactions.at(-1)
    if (current && write.transactionId !== undefined && write.transactionId === lastTransactionId) {
      current.entries.push(entry)
      current.bytes += bytes
    } else {
      transactions.push({ entries: [entry], bytes })
    }
    lastTransactionId = write.transactionId
  }

  const batches: { entries: UploadBatch['crud']; bytes: number }[] = []
  for (const transaction of transactions) {
    const current = batches.at(-1)
    if (current && current.bytes + transaction.bytes <= UPLOAD_BATCH_MAX_BYTES - ENVELOPE_BYTES) {
      current.entries.push(...transaction.entries)
      current.bytes += transaction.bytes
    } else {
      batches.push({ entries: [...transaction.entries], bytes: transaction.bytes })
    }
  }

  return batches.map(({ entries }) => ({
    schema_version: CURRENT_UPLOAD_SCHEMA_VERSION,
    client_id: clientId,
    crud: entries,
  }))
}

export default toUploadBatches
