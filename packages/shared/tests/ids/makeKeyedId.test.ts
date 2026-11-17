import { describe, expect, it } from 'vitest'

import makeKeyedId from '../../src/ids/makeKeyedId.ts'

describe('makeKeyedId', () => {
  it('should make the same id from the same key every time', () => {
    expect(makeKeyedId('message_reaction', 'message-1', 'user-1')).toBe(
      makeKeyedId('message_reaction', 'message-1', 'user-1'),
    )
  })

  it('should make different ids for different keys and tables', () => {
    const ids = new Set([
      makeKeyedId('message_reaction', 'message-1', 'user-1'),
      makeKeyedId('message_reaction', 'message-1', 'user-2'),
      makeKeyedId('read_cursor', 'message-1', 'user-1'),
    ])

    expect(ids.size).toBe(3)
  })

  it('should never change, since devices already in use depend on it', () => {
    expect(makeKeyedId('message_reaction', 'a', 'b')).toMatchInlineSnapshot(`"d0a18a81-69e5-52a5-a1b6-37f5def1b0bb"`)
  })
})
