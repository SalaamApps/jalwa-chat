import type { Actor } from '@jalwa/shared/permissions/Actor'
import { CURRENT_UPLOAD_SCHEMA_VERSION } from '@jalwa/shared/uploads/uploadSchemaVersion'
import { type CrudEntry, UploadOperation } from '@jalwa/shared/uploads/UploadBatch'

import uploadBatch from '../../src/sync/uploadBatch.ts'
import createTestStorage from './createTestStorage.ts'
import type { TestDatabase } from './setupTestDatabase.ts'

type EntryWithoutIds = Omit<CrudEntry, 'op_id' | 'tx_id'>

// Builders for the writes a device uploads, in the shape PowerSync's CrudEntry.toJSON() gives
export const put = (type: string, id: string, data: Record<string, unknown>): EntryWithoutIds => ({
  op: UploadOperation.put,
  type,
  id,
  data,
})

export const patch = (type: string, id: string, data: Record<string, unknown>): EntryWithoutIds => ({
  op: UploadOperation.patch,
  type,
  id,
  data,
})

export const remove = (type: string, id: string): EntryWithoutIds => ({ op: UploadOperation.delete, type, id })

/**
 * A device for tests: numbers its writes and local transactions as PowerSync would, and uploads them straight to
 * uploadBatch. Each argument to `send` is one local transaction.
 *
 * @example
 * const device = createTestDevice(testDatabase, actor)
 * await device.send([put('message', id, { room_id, content: 'Hi', client_created_at: new Date() })])
 */
const createTestDevice = (
  testDatabase: TestDatabase,
  actor: Actor,
  { clientId = crypto.randomUUID(), storage = createTestStorage() } = {},
) => {
  let nextOpId = 1
  let nextTransactionId = 1

  const build = (...transactions: EntryWithoutIds[][]): CrudEntry[] =>
    transactions.flatMap((entries) => {
      const transactionId = nextTransactionId++
      return entries.map((entry) => ({ ...entry, op_id: nextOpId++, tx_id: transactionId }))
    })

  const sendEntries = (
    crud: CrudEntry[],
    { schemaVersion = CURRENT_UPLOAD_SCHEMA_VERSION, minimumSchemaVersion = 1 } = {},
  ) =>
    uploadBatch(
      { db: testDatabase.db, storage, actor, minimumSchemaVersion },
      { schema_version: schemaVersion, client_id: clientId, crud },
    )

  return {
    clientId,
    build,
    sendEntries,
    send: (...transactions: EntryWithoutIds[][]) => sendEntries(build(...transactions)),
    readRejections: () =>
      testDatabase.db
        .selectFrom('sync.write_rejection')
        .selectAll()
        .where('client_id', '=', clientId)
        .orderBy('created_at')
        .execute(),
  }
}

export default createTestDevice
