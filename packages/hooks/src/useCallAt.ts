import { useEffect } from 'react'

// A longer delay than setTimeout can hold (about 24 days) would fire at once, so it waits the most it can
const MAX_TIMEOUT_MS = 2 ** 31 - 1

/**
 * Calls back once a time passes, such as when the soonest mute runs out, so what depends on the clock shows its change
 * without waiting for the rows to change. Give it a stable callback.
 */
const useCallAt = (time: Date | null, callback: () => void) => {
  const at = time?.getTime() ?? null

  useEffect(() => {
    if (at === null) return
    const timer = setTimeout(callback, Math.min(Math.max(at - Date.now(), 0), MAX_TIMEOUT_MS))
    return () => {
      clearTimeout(timer)
    }
  }, [at, callback])
}

export default useCallAt
