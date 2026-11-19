import { useQuery } from '@powersync/react'
import { useMemo } from 'react'

type NameRow = { user_id: string; name: string | null }

/**
 * Everyone's name the device knows in a workspace, from the member rows of the rooms it holds. Someone the device
 * shares no room with shows as "Someone".
 */
const usePeopleNames = (workspaceId: string) => {
  const { data } = useQuery<NameRow>(
    'SELECT user_id, max(name) AS name FROM room_member WHERE workspace_id = ? GROUP BY user_id',
    [workspaceId],
  )

  return useMemo(() => {
    const namesById = new Map(data.map((row) => [row.user_id, row.name ?? 'Someone']))
    return { namesById, nameOf: (userId: string | null) => (userId && namesById.get(userId)) || 'Someone' }
  }, [data])
}

export default usePeopleNames
