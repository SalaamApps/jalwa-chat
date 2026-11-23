import { type UploadBatch, UploadOperation } from '@jalwa/shared/uploads/UploadBatch'
import { CURRENT_UPLOAD_SCHEMA_VERSION } from '@jalwa/shared/uploads/uploadSchemaVersion'
import { type CrudEntry, UpdateType } from '@powersync/common'

import toUploadData from './toUploadData.ts'

type LocalWrite = Pick<CrudEntry, 'clientId' | 'op' | 'table' | 'id' | 'transactionId' | 'opData'>

const OPERATIONS: Record<UpdateType, UploadOperation> = {
  [UpdateType.PUT]: UploadOperation.put,
  [UpdateType.PATCH]: UploadOperation.patch,
  [UpdateType.DELETE]: UploadOperation.delete,
}

/**
 * The body of `POST /sync/upload` for one local transaction, from PowerSync's getNextCrudTransaction, with each row's
 * columns turned back into the shapes the backend checks. Sending one transaction a request keeps it whole, and a
 * transaction is a message with at most 10 files and a poll or task, so it is far under the backend's 8 MB limit.
 */
const toUploadBatch = (crud: LocalWrite[], clientId: string): UploadBatch => ({
  schema_version: CURRENT_UPLOAD_SCHEMA_VERSION,
  client_id: clientId,
  crud: crud.map((write) => ({
    op_id: write.clientId,
    op: OPERATIONS[write.op],
    type: write.table,
    id: write.id,
    tx_id: write.transactionId,
    data: toUploadData(write.table, write.opData),
  })),
})

export default toUploadBatch
