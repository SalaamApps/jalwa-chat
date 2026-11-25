import useCallAt from '@jalwa/hooks/useCallAt'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { AppState } from 'react-native'

/**
 * The time, for what depends on it, such as a red time or "Today": moved on as the soonest of `times` passes, at
 * midnight, and when the app comes back to the front, so it never stays the time the screen first drew.
 */
const useClock = (times: (string | null)[]) => {
  const [now, setNow] = useState(() => new Date())
  const tick = useCallback(() => {
    setNow(new Date())
  }, [])
  const next = useMemo(() => {
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
    const soonest = times.reduce<Date>((best, time) => {
      const at = time ? new Date(time) : null
      return at && at > now && at < best ? at : best
    }, midnight)
    return soonest
  }, [times, now])
  useCallAt(next, tick)

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') tick()
    })
    return () => {
      subscription.remove()
    }
  }, [tick])

  return now
}

export default useClock
