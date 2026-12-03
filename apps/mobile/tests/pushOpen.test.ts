import { describe, expect, it } from 'vitest'

import { clearRoomOnScreen, isRoomOnScreen, setRoomOnScreen } from '../src/notifications/pushOpen.ts'

describe('roomOnScreen', () => {
  it('should keep a room opened over another, which only then learns it is covered', () => {
    const under = { userId: 'mo', roomId: 'science' }
    const over = { userId: 'mo', roomId: 'football' }

    setRoomOnScreen(under)
    setRoomOnScreen(over)
    clearRoomOnScreen(under)
    expect(isRoomOnScreen(over)).toBe(true)

    clearRoomOnScreen(over)
    expect(isRoomOnScreen(over)).toBe(false)
  })
})
