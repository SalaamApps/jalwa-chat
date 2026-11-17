import { UploadOperation } from '@jalwa/shared/uploads/UploadBatch'
import { describe, expect, it } from 'vitest'

import groupTransactions from '../../../src/sync/groupTransactions.ts'

const entry = (opId: number, txId: number | null) => ({
  op_id: opId,
  op: UploadOperation.put,
  type: 'message',
  id: `row-${opId}`,
  tx_id: txId,
})

describe('groupTransactions', () => {
  it('should keep the writes of each local transaction together, in order', () => {
    const groups = groupTransactions([entry(1, 10), entry(2, 10), entry(3, 11), entry(4, 12), entry(5, 12)])

    expect(groups.map((group) => [group.id, group.entries.map((item) => item.op_id)])).toEqual([
      [10, [1, 2]],
      [11, [3]],
      [12, [4, 5]],
    ])
  })

  it('should make each write without a transaction its own', () => {
    const groups = groupTransactions([entry(1, null), entry(2, null)])

    expect(groups.map((group) => group.id)).toEqual([-1, -2])
  })

  it('should give nothing for nothing', () => {
    expect(groupTransactions([])).toEqual([])
  })
})
