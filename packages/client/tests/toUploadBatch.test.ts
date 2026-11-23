import { UpdateType } from '@powersync/common'
import { describe, expect, it } from 'vitest'

import toUploadBatch from '../src/toUploadBatch.ts'

describe('toUploadBatch', () => {
  it('should send each write with its operation, table and transaction, in the shapes the backend checks', () => {
    const batch = toUploadBatch(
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

    expect(batch).toEqual({
      schema_version: 1,
      client_id: 'client-1',
      crud: [
        { op_id: 1, op: 'PUT', type: 'poll', id: 'poll-1', tx_id: 7, data: { allows_multiple: true, options: [] } },
        { op_id: 2, op: 'DELETE', type: 'message_reaction', id: 'reaction-1', tx_id: 8, data: undefined },
      ],
    })
  })
})
