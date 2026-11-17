import type { Actor } from '@jalwa/shared/permissions/Actor'
import type { CrudEntry } from '@jalwa/shared/uploads/UploadBatch'
import type { Transaction } from 'kysely'

import type { Database } from '../database/types.ts'
import type { FileStorage } from '../infra/storage/FileStorage.ts'

// What a table's handler is given for one write in a local transaction
export type UploadContext = {
  trx: Transaction<Database>
  actor: Actor
  storage: FileStorage
  // Every write in the same local transaction, for writes that only make sense together, such as a forward
  transactionEntries: readonly CrudEntry[]
}

export type TableHandler = {
  put?: (context: UploadContext, entry: CrudEntry) => Promise<void>
  patch?: (context: UploadContext, entry: CrudEntry) => Promise<void>
  delete?: (context: UploadContext, entry: CrudEntry) => Promise<void>
}
