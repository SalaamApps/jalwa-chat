import { UpdateType } from '@powersync/common'
import { describe, expect, it } from 'vitest'

import toUploadBatches from '../src/toUploadBatches.ts'

describe('toUploadBatches', () => {
  it('should send each write with its operation, table and transaction, in the shapes the backend checks', () => {
    const batches = toUploadBatches(
      [
        {
          clientId: 1,
          op: UpdateType.PUT,
          table: 'poll',
          id: 'poll-1',
          transactionId: 7,
          opData: { allows_multiple: 1, options: '[]' },
        },
        { clientId: 2, op: UpdateType.DELETE, table: 'message_reaction', id: 'reaction-1', transactionId: 8 },
      ],
      'client-1',
    )

    expect(batches).toEqual([
      {
        schema_version: 1,
        client_id: 'client-1',
        crud: [
          { op_id: 1, op: 'PUT', type: 'poll', id: 'poll-1', tx_id: 7, data: { allows_multiple: true, options: [] } },
          { op_id: 2, op: 'DELETE', type: 'message_reaction', id: 'reaction-1', tx_id: 8, data: undefined },
        ],
      },
    ])
  })

  it('should split a queue over the size limit into requests in order, never splitting a transaction', () => {
    const write = (clientId: number, transactionId: number) => ({
      clientId,
      op: UpdateType.PUT,
      table: 'message',
      id: `message-${String(clientId)}`,
      transactionId,
      // About 3 MB, so two fit in a request and three do not
      opData: { content: 'x'.repeat(3_000_000) },
    })

    const batches = toUploadBatches([write(1, 1), write(2, 2), write(3, 2), write(4, 2), write(5, 3)], 'client-1')

    expect(batches.map((batch) => batch.crud.map((entry) => entry.op_id))).toEqual([[1], [2, 3, 4], [5]])
  })
})
