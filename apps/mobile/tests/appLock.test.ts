import { describe, expect, it } from 'vitest'

import type { AccountLock } from '../src/lock/lockStorage.ts'
import { isAwayTooLong, tryPasscode } from '../src/lock/passcodeTry.ts'
import waitAfter from '../src/lock/waitAfter.ts'

const lock: AccountLock = { passcode: '135790', lockAfterMs: 60_000, useBiometrics: true, failures: 0, waitUntil: null }
const NOW = 1_000_000

describe('waitAfter', () => {
  it('should not wait for the first five wrong passcodes', () => {
    expect([0, 1, 4].map(waitAfter)).toEqual([0, 0, 0])
  })

  it('should wait 30 seconds after the fifth, doubling each time, up to an hour', () => {
    expect([5, 6, 7, 20].map(waitAfter)).toEqual([30_000, 60_000, 120_000, 3_600_000])
  })
})

describe('tryPasscode', () => {
  it('should open with the right passcode, changing nothing', () => {
    expect(tryPasscode(lock, '135790', NOW)).toEqual({ check: { ok: true }, saved: null })
  })

  it('should count a wrong passcode', () => {
    expect(tryPasscode(lock, '000000', NOW)).toEqual({
      check: { ok: false, waitUntil: null },
      saved: { ...lock, failures: 1 },
    })
  })

  it('should make the try after the fifth wrong passcode wait', () => {
    expect(tryPasscode({ ...lock, failures: 4 }, '000000', NOW)).toEqual({
      check: { ok: false, waitUntil: NOW + 30_000 },
      saved: { ...lock, failures: 5, waitUntil: NOW + 30_000 },
    })
  })

  it('should refuse even the right passcode while a wait runs, without counting it', () => {
    const waiting = { ...lock, failures: 5, waitUntil: NOW + 10_000 }

    expect(tryPasscode(waiting, '135790', NOW)).toEqual({ check: { ok: false, waitUntil: NOW + 10_000 }, saved: null })
  })

  it('should not let a clock moved back stretch a wait', () => {
    const waiting = { ...lock, failures: 5, waitUntil: NOW + 30_000 }
    const movedBack = NOW - 3_600_000

    expect(tryPasscode(waiting, '135790', movedBack).check).toEqual({ ok: false, waitUntil: movedBack + 30_000 })
  })

  it('should clear the wrong tries once right after a wait', () => {
    const waited = { ...lock, failures: 5, waitUntil: NOW - 1 }

    expect(tryPasscode(waited, '135790', NOW)).toEqual({ check: { ok: true }, saved: lock })
  })
})

describe('isAwayTooLong', () => {
  it('should lock after the time away, and not before', () => {
    expect([isAwayTooLong(59_999, lock), isAwayTooLong(60_000, lock)]).toEqual([false, true])
  })

  it('should lock at once when set to immediately', () => {
    expect(isAwayTooLong(0, { ...lock, lockAfterMs: 0 })).toBe(true)
  })

  it('should lock when the clock moved back while away', () => {
    expect(isAwayTooLong(-5_000, lock)).toBe(true)
  })
})
