import { BlurView } from 'expo-blur'
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { AppState, StyleSheet } from 'react-native'

import { type AccountLock, readAccountLock, writeAccountLock } from './lockStorage.ts'
import { isAwayTooLong, type PasscodeCheck, tryPasscode } from './passcodeTry.ts'
import { useSession } from '../auth/SessionContext.tsx'
import { rememberLockedAccounts } from '../notifications/pushState.ts'

type AppLockContextValue = {
  // Whether the open account is locked now, or not yet known
  isLocked: boolean
  isUnknown: boolean
  // Each account's lock, missing while it is read and null for none
  locks: Map<string, AccountLock | null>
  setLock: (userId: string, lock: AccountLock | null) => Promise<void>
  checkPasscode: (userId: string, passcode: string) => Promise<PasscodeCheck>
  // Opens the account on screen, after Face ID, a fingerprint or its passcode
  unlock: () => void
}

const AppLockContext = createContext<AppLockContextValue | null>(null)

/**
 * Each account's own lock, so a child using their account on a parent's phone can't open the parent's. A locked
 * account asks for Face ID, a fingerprint or its passcode when the app opens, when switched to, and when the app comes
 * back after its time away; while it is open, the app switcher shows it blurred.
 */
export const AppLockProvider = ({ children }: { children: ReactNode }) => {
  const { accounts, session } = useSession()
  const activeUserId = session?.userId ?? null
  const [locks, setLocks] = useState(new Map<string, AccountLock | null>())
  const [unlockedUserId, setUnlockedUserId] = useState<string | null>(null)
  const [appState, setAppState] = useState<string | null | undefined>(AppState.currentState)
  // Another account always asks again, even one unlocked a moment ago
  const [shownUserId, setShownUserId] = useState(activeUserId)
  if (shownUserId !== activeUserId) {
    setShownUserId(activeUserId)
    setUnlockedUserId(null)
  }
  const activeLock = activeUserId ? locks.get(activeUserId) : null
  const latestLock = useRef(activeLock)
  latestLock.current = activeLock
  const backgroundedAt = useRef<number | null>(null)
  const latestAccounts = useRef(accounts)
  latestAccounts.current = accounts
  const read = useRef(new Set<string>())

  // Reads each account's lock once, and forgets those of accounts signed out, so one added again starts unlocked
  useEffect(() => {
    const userIds = new Set(accounts.map((account) => account.userId))
    for (const userId of read.current) {
      if (userIds.has(userId)) continue
      read.current.delete(userId)
      setLocks((current) => {
        const next = new Map(current)
        next.delete(userId)
        return next
      })
    }
    for (const userId of userIds) {
      if (read.current.has(userId)) continue
      read.current.add(userId)
      void readAccountLock(userId)
        .catch((error: unknown): AccountLock => {
          // Kept locked rather than opened: checking the passcode reads it again
          console.error('[LOCK] Could not read the account’s lock', error)
          return { passcode: '', lockAfterMs: 0, useBiometrics: false, failures: 0, waitUntil: null }
        })
        .then((lock) => {
          if (read.current.has(userId)) setLocks((current) => new Map(current).set(userId, lock))
        })
    }
  }, [accounts])

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      setAppState(state)
      if (state === 'background') backgroundedAt.current = Date.now()
      if (state !== 'active' || backgroundedAt.current === null) return

      const away = Date.now() - backgroundedAt.current
      backgroundedAt.current = null
      if (latestLock.current && isAwayTooLong(away, latestLock.current)) setUnlockedUserId(null)
    })
    return () => {
      subscription.remove()
    }
  }, [])

  // So a push for a locked account says only "New message"
  useEffect(() => {
    // Only once every account's lock is read, so none counts as unlocked meanwhile
    if (!accounts.every((account) => locks.has(account.userId))) return
    rememberLockedAccounts([...locks].filter(([, lock]) => lock).map(([userId]) => userId))
  }, [accounts, locks])

  const isLocked = activeUserId !== null && activeLock !== null && unlockedUserId !== activeUserId

  const saveLock = useCallback(async (userId: string, lock: AccountLock | null) => {
    // Never for an account signed out meanwhile, whose lock signing out deleted
    if (!latestAccounts.current.some((account) => account.userId === userId)) return
    await writeAccountLock(userId, lock)
    setLocks((current) => new Map(current).set(userId, lock))
  }, [])

  const setLock = useCallback(
    async (userId: string, lock: AccountLock | null) => {
      await saveLock(userId, lock)
      // Locking the account in use keeps it open until the app is next away
      if (userId === activeUserId) setUnlockedUserId(userId)
    },
    [saveLock, activeUserId],
  )

  // One try at a time, so two quick tries can't both count from the same wrong tries
  const checking = useRef<Promise<unknown>>(Promise.resolve())
  const checkPasscode = useCallback(
    (userId: string, passcode: string): Promise<PasscodeCheck> => {
      const check = checking.current.then(async (): Promise<PasscodeCheck> => {
        const lock = await readAccountLock(userId)
        // No lock to check: signing out deleted it, or it was turned off elsewhere
        if (!lock) return { ok: true }

        const { check: result, saved } = tryPasscode(lock, passcode, Date.now())
        if (saved) await saveLock(userId, saved)
        return result
      })
      checking.current = check.catch(() => undefined)
      return check
    },
    [saveLock],
  )

  const unlock = useCallback(() => {
    setUnlockedUserId(activeUserId)
  }, [activeUserId])

  const isUnknown = activeUserId !== null && activeLock === undefined
  const value = useMemo(
    () => ({ isLocked, isUnknown, locks, setLock, checkPasscode, unlock }),
    [isLocked, isUnknown, locks, setLock, checkPasscode, unlock],
  )

  return (
    <AppLockContext value={value}>
      {children}
      {/* shortcut: Android may take the app switcher's picture before this draws, and a sheet open over the app stays
          sharp; FLAG_SECURE would be sure, but also blocks screenshots. Check in the Android pass */}
      {activeLock && !isLocked && appState !== 'active' && (
        <BlurView testID='lock-privacy-blur' style={StyleSheet.absoluteFill} intensity={100} tint='default' />
      )}
    </AppLockContext>
  )
}

export const useAppLock = () => {
  const value = useContext(AppLockContext)
  if (!value) throw new Error('useAppLock needs an AppLockProvider')
  return value
}
