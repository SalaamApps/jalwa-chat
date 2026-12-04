import { describe, expect, it } from 'vitest'

import { keepAccounts, shouldSend } from '../src/notifications/installEdits.ts'
import {
  EMPTY_PUSH_STATE,
  unreadTotalOf,
  withLockedAccounts,
  withoutAccount,
  withPushRoom,
  withUnreadRooms,
} from '../src/notifications/pushStateEdits.ts'

const HOUR_MS = 60 * 60_000

describe('withUnreadRooms', () => {
  it('should keep an account’s unread rooms, sorted', () => {
    expect(withUnreadRooms(EMPTY_PUSH_STATE, 'mo', ['b', 'a']).unreadRoomIds).toEqual({ mo: ['a', 'b'] })
  })

  it('should return the same state when the rooms have not changed, so nothing is saved', () => {
    const state = withUnreadRooms(EMPTY_PUSH_STATE, 'mo', ['a', 'b'])

    expect(withUnreadRooms(state, 'mo', ['b', 'a'])).toBe(state)
  })

  it('should keep an empty list once everything is read, so later pushes still count', () => {
    const state = withUnreadRooms(withUnreadRooms(EMPTY_PUSH_STATE, 'mo', ['a']), 'mo', [])

    expect(state.unreadRoomIds).toEqual({ mo: [] })
    expect(withPushRoom(state, 'mo', 'a').unreadRoomIds).toEqual({ mo: ['a'] })
  })
})

describe('withPushRoom', () => {
  const state = withUnreadRooms(EMPTY_PUSH_STATE, 'mo', ['b'])

  it('should add the room of a push', () => {
    expect(withPushRoom(state, 'mo', 'a').unreadRoomIds).toEqual({ mo: ['a', 'b'] })
  })

  it('should count a room only once, however many pushes it gets', () => {
    expect(withPushRoom(state, 'mo', 'b')).toBe(state)
  })

  it('should ignore an account the app has not opened on this phone', () => {
    expect(withPushRoom(state, 'tara', 'a')).toBe(state)
  })
})

describe('unreadTotalOf', () => {
  it('should count the unread rooms of every account, for the number on the app icon', () => {
    const state = withUnreadRooms(withUnreadRooms(EMPTY_PUSH_STATE, 'mo', ['a', 'b']), 'tara', ['c'])

    expect(unreadTotalOf(state)).toBe(3)
    expect(unreadTotalOf(EMPTY_PUSH_STATE)).toBe(0)
  })
})

describe('withLockedAccounts', () => {
  it('should keep the locked accounts, sorted, and the same state when unchanged', () => {
    const state = withLockedAccounts(EMPTY_PUSH_STATE, ['tara', 'mo'])

    expect(state.lockedUserIds).toEqual(['mo', 'tara'])
    expect(withLockedAccounts(state, ['mo', 'tara'])).toBe(state)
  })
})

describe('withoutAccount', () => {
  it('should forget a signed out account’s rooms and lock, and keep the others', () => {
    const state = withLockedAccounts(withUnreadRooms(withUnreadRooms(EMPTY_PUSH_STATE, 'mo', ['a']), 'tara', ['b']), [
      'mo',
      'tara',
    ])

    expect(withoutAccount(state, 'mo')).toEqual({ unreadRoomIds: { tara: ['b'] }, lockedUserIds: ['tara'] })
  })
})

describe('shouldSend', () => {
  const now = Date.UTC(2026, 10, 26, 12)
  const last = { at: now - HOUR_MS, what: 'token-1' }

  it('should send an account the backend has not heard about', () => {
    expect(shouldSend(undefined, 'token-1', now, false)).toBe(true)
  })

  it('should not send again what the backend heard within the day', () => {
    expect(shouldSend(last, 'token-1', now, false)).toBe(false)
  })

  it('should send when something changed, such as the token or the permission', () => {
    expect(shouldSend(last, 'token-2', now, false)).toBe(true)
  })

  it('should send once a day as the heartbeat', () => {
    expect(shouldSend({ ...last, at: now - 24 * HOUR_MS }, 'token-1', now, false)).toBe(true)
  })

  it('should send when forced, as when the token changes', () => {
    expect(shouldSend(last, 'token-1', now, true)).toBe(true)
  })
})

describe('keepAccounts', () => {
  it('should forget the device ids and sends of accounts no longer on the phone', () => {
    const install = {
      installId: 'phone',
      deviceIds: { mo: 'd1', tara: 'd2' },
      sent: { mo: { at: 1, what: 'x' }, tara: { at: 2, what: 'y' } },
      firstSyncMs: { mo: 900, tara: 1200 },
    }

    expect(keepAccounts(install, ['tara'])).toEqual({
      installId: 'phone',
      deviceIds: { tara: 'd2' },
      sent: { tara: { at: 2, what: 'y' } },
      firstSyncMs: { tara: 1200 },
    })
  })
})
