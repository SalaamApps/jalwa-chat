import type { AccountLock } from './lockStorage.ts'
import waitAfter from './waitAfter.ts'

export type PasscodeCheck = { ok: true } | { ok: false; waitUntil: number | null }

/** Whether time away locks the account again. A clock moved back, making it negative, locks too. */
export const isAwayTooLong = (awayMs: number, lock: AccountLock) => awayMs < 0 || awayMs >= lock.lockAfterMs

/**
 * A try of the passcode at `now`: refused while a wait runs, without counting; otherwise right, clearing the wrong
 * tries, or wrong, counting it and setting the wait the next try has. Gives the lock to save, if it changed.
 */
export const tryPasscode = (
  lock: AccountLock,
  passcode: string,
  now: number,
): { check: PasscodeCheck; saved: AccountLock | null } => {
  if (lock.waitUntil && now < lock.waitUntil) {
    // shortcut: a clock moved forward ends the wait early; a boot-relative clock would hold it, if guessing shows up
    // A clock moved back can't stretch the wait past what it was set to
    const waitUntil = Math.min(lock.waitUntil, now + waitAfter(lock.failures))
    return { check: { ok: false, waitUntil }, saved: waitUntil === lock.waitUntil ? null : { ...lock, waitUntil } }
  }

  if (passcode === lock.passcode) {
    return {
      check: { ok: true },
      saved: lock.failures === 0 && !lock.waitUntil ? null : { ...lock, failures: 0, waitUntil: null },
    }
  }

  const failures = lock.failures + 1
  const wait = waitAfter(failures)
  const waitUntil = wait > 0 ? now + wait : null
  return { check: { ok: false, waitUntil }, saved: { ...lock, failures, waitUntil } }
}
