import { useEffect } from 'react'

import { useSession } from '../auth/SessionContext.tsx'

const IDLE_LOCK_MS = 5 * 60 * 1000 // 5 mins
const CHECK_EVERY_MS = 10 * 1000 // 10 secs
// Writing on every key press would be wasteful, and a few seconds either way doesn't matter
const NOTE_ACTIVITY_EVERY_MS = 15 * 1000 // 15 secs
// Shared by the tabs, so typing in one keeps the others open
const ACTIVE_AT_KEY = 'jalwa.activeAt'

/** Locks an account with a passcode after 5 minutes without a key press or click in any tab. */
const useIdleLock = (isEnabled: boolean) => {
  const { lock } = useSession()

  useEffect(() => {
    if (!isEnabled) return

    let notedAt = 0
    const handleActivity = () => {
      const now = Date.now()
      if (now - notedAt < NOTE_ACTIVITY_EVERY_MS) return
      notedAt = now
      localStorage.setItem(ACTIVE_AT_KEY, String(now))
    }
    handleActivity()

    const timer = setInterval(() => {
      const activeAt = Number(localStorage.getItem(ACTIVE_AT_KEY) ?? 0)
      if (Date.now() - activeAt > IDLE_LOCK_MS) void lock()
    }, CHECK_EVERY_MS)
    window.addEventListener('keydown', handleActivity)
    window.addEventListener('pointerdown', handleActivity)
    return () => {
      clearInterval(timer)
      window.removeEventListener('keydown', handleActivity)
      window.removeEventListener('pointerdown', handleActivity)
    }
  }, [isEnabled, lock])
}

export default useIdleLock
