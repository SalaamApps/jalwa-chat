import { describe, expect, it } from 'vitest'

import voiceQueueOf from '../src/voiceQueueOf.ts'

describe('voiceQueueOf', () => {
  it('should queue the voice notes of later messages, in order, leaving out deleted ones', () => {
    const messages = [
      { id: 'a', deleted_at: null },
      { id: 'b', deleted_at: null },
      { id: 'c', deleted_at: '2026-11-25T10:00:00.000Z' },
      { id: 'd', deleted_at: null },
    ]
    const voice = (id: string) => ({ id, kind: 'audio' })
    const attachmentsByMessage = new Map([
      ['a', [voice('a1')]],
      ['b', [{ id: 'b1', kind: 'image' }, voice('b2')]],
      ['c', [voice('c1')]],
      ['d', [voice('d1')]],
    ])
    expect(voiceQueueOf(messages, attachmentsByMessage, 'a').map((attachment) => attachment.id)).toEqual(['b2', 'd1'])
    expect(voiceQueueOf(messages, attachmentsByMessage, 'd')).toEqual([])
  })
})
