import { describe, expect, it } from 'vitest'

import notSentOf, { editsNotSavedOf } from '../src/room/notSentOf.ts'

const rejection = (extra: Partial<Parameters<typeof notSentOf>[0][number]>) => ({
  id: 'r1',
  table_name: 'message',
  operation: 'PUT',
  row_id: 'm1',
  reason: 'Only admins can post in this room.',
  content: JSON.stringify({ room_id: 'science', content: 'Hello', reply_to_message_id: 'q1', thread_id: null }),
  ...extra,
})

describe('notSentOf', () => {
  it("should give each refused new message's room, text and reason", () => {
    expect(notSentOf([rejection({})])).toEqual([
      {
        rejectionId: 'r1',
        messageId: 'm1',
        roomId: 'science',
        text: 'Hello',
        replyToMessageId: 'q1',
        reason: 'Only admins can post in this room.',
      },
    ])
  })

  it('should leave out other refused writes, thread replies, and ones it cannot read', () => {
    expect(
      notSentOf([
        rejection({ table_name: 'message_reaction' }),
        rejection({ operation: 'PATCH' }),
        rejection({ content: null }),
        rejection({ content: 'not json' }),
        rejection({ content: JSON.stringify({ room_id: 'science', content: 'Hi', thread_id: 't1' }) }),
      ]),
    ).toEqual([])
  })
})

describe('editsNotSavedOf', () => {
  it("should give each refused edit's message, text and reason, and nothing else", () => {
    const edit = rejection({
      operation: 'PATCH',
      reason: 'It was changed elsewhere.',
      content: JSON.stringify({ content: 'Fixed', edit_base_at: null }),
    })

    expect(editsNotSavedOf([edit, rejection({})])).toEqual([
      { rejectionId: 'r1', messageId: 'm1', text: 'Fixed', reason: 'It was changed elsewhere.' },
    ])
  })
})
