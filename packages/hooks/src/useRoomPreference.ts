import selectRoomPreference from '@jalwa/client/queries/selectRoomPreference'
import { useQuery } from '@powersync/react'

import useClientDatabase from './useClientDatabase.ts'

// The person's own settings for a room, null until they change one, kept live. Change them with updateRoomPreference.
const useRoomPreference = ({ userId, roomId }: { userId: string; roomId: string }) => {
  const db = useClientDatabase()
  const { data, isLoading, error } = useQuery(selectRoomPreference(db, { userId, roomId }))
  // useQuery keeps the last room's row while the new query runs
  return { preference: data.find((row) => row.room_id === roomId) ?? null, isLoading, error }
}

export default useRoomPreference
