import { useEffect, useState } from 'react'

const SYNC_WAIT_MS = 10 * 1000 // 10 secs

/**
 * Whether something just made on the server has had long enough to reach the phone. Offline it can't arrive yet, so the
 * screen that made it stops waiting and says so.
 */
const useIsWaitOver = (createdId: string | null) => {
  const [isWaitOver, setWaitOver] = useState(false)

  useEffect(() => {
    if (!createdId) return
    const timer = setTimeout(() => {
      setWaitOver(true)
    }, SYNC_WAIT_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [createdId])

  return isWaitOver
}

export default useIsWaitOver
