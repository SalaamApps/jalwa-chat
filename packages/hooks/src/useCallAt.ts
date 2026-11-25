import { useEffect } from 'react'

// A longer delay than setTimeout can hold (about 24 days) would fire at once, so it waits the most it can, then again
const MAX_TIMEOUT_MS = 2 ** 31 - 1

/**
 * Calls back once a time passes, such as when the soonest mute runs out, so what depends on the clock shows its change
 * without waiting for the rows to change. Give it a stable callback.
 */
const useCallAt = (time: Date | null, callback: () => void) => {
  const at = time?.getTime() ?? null

  useEffect(() => {
    if (at === null) return
    let timer: ReturnType<typeof setTimeout>
    const wait = () => {
      const left = at - Date.now()
      timer = setTimeout(left > MAX_TIMEOUT_MS ? wait : callback, Math.min(Math.max(left, 0), MAX_TIMEOUT_MS))
    }
    wait()
    return () => {
      clearTimeout(timer)
    }
  }, [at, callback])
}

export default useCallAt
