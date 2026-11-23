import { UPLOAD_BATCH_MAX_ENTRIES } from '@jalwa/shared/uploads/UploadBatch'
import { UpdateType, type CrudEntry, type CrudTransaction } from '@powersync/common'
import { describe, expect, it, vi } from 'vitest'

import takeUploadBatch from '../src/takeUploadBatch.ts'

const transaction = (transactionId: number, size: number, content = '') => {
  const crud = Array.from({ length: size }, (_, index) => ({
    clientId: transactionId * 10_000 + index,
    op: UpdateType.PUT,
    table: 'read_cursor',
    id: `${String(transactionId)}-${String(index)}`,
    transactionId,
    opData: { read_seq: 1, content },
  }))
  return { crud: crud as unknown as CrudEntry[], transactionId, complete: vi.fn() } as unknown as CrudTransaction
}

const queueOf = (transactions: CrudTransaction[]) => ({
  getClientId: () => Promise.resolve('client-1'),
  // eslint-disable-next-line @typescript-eslint/require-await -- An async generator, as PowerSync gives
  getCrudTransactions: async function* () {
    yield* transactions
    return null
  },
})

describe('takeUploadBatch', () => {
  it('should take whole transactions up to the entry limit, and complete through the last one taken', async () => {
    const half = UPLOAD_BATCH_MAX_ENTRIES / 2
    const transactions = [transaction(1, half), transaction(2, half - 1), transaction(3, 2)]

    const batch = await takeUploadBatch(queueOf(transactions))

    expect(batch?.body.crud.length).toBe(UPLOAD_BATCH_MAX_ENTRIES - 1)
    await batch?.complete()
    expect(transactions[1]?.complete).toHaveBeenCalledOnce()
    expect(transactions[2]?.complete).not.toHaveBeenCalled()
  })

  it('should take nothing from an empty queue', async () => {
    expect(await takeUploadBatch(queueOf([]))).toBeNull()
  })

  it('should stop before the byte limit, but take a first transaction over it, which cannot be split', async () => {
    const megabytes = (count: number) => 'x'.repeat(count * 1024 * 1024)
    const underLimit = [transaction(1, 1, megabytes(5)), transaction(2, 1, megabytes(4))]
    const overLimit = [transaction(3, 1, megabytes(9)), transaction(4, 1)]

    expect((await takeUploadBatch(queueOf(underLimit)))?.body.crud.map((entry) => entry.id)).toEqual(['1-0'])
    expect((await takeUploadBatch(queueOf(overLimit)))?.body.crud.map((entry) => entry.id)).toEqual(['3-0'])
  })
})
