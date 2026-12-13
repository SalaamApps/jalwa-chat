import useCallAt from '@jalwa/hooks/useCallAt'
import { useCallback, useEffect, useMemo, useState } from 'react'

/**
 * The time, for what depends on it, such as a red time or "Today": moved on as the soonest of `times` passes, at
 * midnight, and when the tab shows again, so a tab left open for days never shows the day it first drew. As the
 * phone's useClock, with the tab's visibility in place of the app's state.
 */
const useClock = (times: (string | null)[]) => {
  const [now, setNow] = useState(() => new Date())
  const tick = useCallback(() => {
    setNow(new Date())
  }, [])
  const next = useMemo(() => {
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
    return times.reduce<Date>((best, time) => {
      const at = time ? new Date(time) : null
      return at && at > now && at < best ? at : best
    }, midnight)
  }, [times, now])
  useCallAt(next, tick)

  useEffect(() => {
    const handleVisible = () => {
      if (document.visibilityState === 'visible') tick()
    }
    document.addEventListener('visibilitychange', handleVisible)
    return () => {
      document.removeEventListener('visibilitychange', handleVisible)
    }
  }, [tick])

  return now
}

export default useClock
