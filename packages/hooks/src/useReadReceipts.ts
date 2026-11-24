import selectReadReceipts from '@jalwa/client/queries/selectReadReceipts'
import { useQuery, useSyncStream } from '@powersync/react'

import useClientDatabase from './useClientDatabase.ts'

/**
 * How far each member of a room has read, the furthest first, and the room's newest seq, kept live. The device holds
 * a room's receipts only while something shows them, so this subscribes to them until it unmounts.
 */
const useReadReceipts = (roomId: string) => {
  const db = useClientDatabase()
  useSyncStream({ name: 'room_receipts', parameters: { room_id: roomId } })
  const { data, isLoading, error } = useQuery(selectReadReceipts(db, { roomId }))
  // useQuery keeps the last room's rows while the new query runs, and they would be read against this room
  const receipts = data.filter((receipt) => receipt.room_id === roomId)
  return { receipts, newestSeq: receipts[0]?.newest_seq ?? 0, isLoading, error }
}

export default useReadReceipts
