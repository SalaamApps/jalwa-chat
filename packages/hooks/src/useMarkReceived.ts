import selectUnreceivedRooms from '@jalwa/client/queries/selectUnreceivedRooms'
import markReceived from '@jalwa/client/writes/markReceived'
import { useQuery } from '@powersync/react'
import { useEffect, useRef, useState } from 'react'

import useClientDatabase from './useClientDatabase.ts'

// Gathers a burst of messages, so a busy room sends its received position at most this often, not once per message
const RECEIVED_INTERVAL_MS = 3 * 1000 // 3 secs
// Up to this much more, at random, so a big room's devices don't all send at once
const RECEIVED_JITTER_MS = 3 * 1000 // 3 secs

/**
 * Tells the server how far each of the person's rooms has reached the device, for the delivered ticks, while the app
 * runs. A phone asleep does the same from a push's receipt.
 */
const useMarkReceived = (userId: string) => {
  const db = useClientDatabase()
  const { data } = useQuery(selectUnreceivedRooms(db))
  const latest = useRef(data)
  latest.current = data
  const hasUnreceived = data.length > 0
  // Counts the writes, so messages that came during one start the next wait
  const [round, setRound] = useState(0)

  // The wait starts with the first message and isn't put back by the ones after it
  useEffect(() => {
    if (!hasUnreceived) return
    const timer = setTimeout(
      () => {
        markReceived(db, { userId, rooms: latest.current })
          .catch((error: unknown) => {
            console.error('[RECEIVED] Could not mark rooms received', error)
          })
          .finally(() => {
            setRound((current) => current + 1)
          })
      },
      RECEIVED_INTERVAL_MS + Math.random() * RECEIVED_JITTER_MS,
    )
    return () => {
      clearTimeout(timer)
    }
  }, [db, userId, hasUnreceived, round])
}

export default useMarkReceived
