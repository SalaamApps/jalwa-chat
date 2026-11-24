import selectPeopleNames from '@jalwa/client/queries/selectPeopleNames'
import { useQuery } from '@powersync/react'
import { useMemo } from 'react'

import useClientDatabase from './useClientDatabase.ts'

/**
 * Everyone's name the device knows in a workspace, from the member rows of the rooms it holds, kept live. Someone the
 * device shares no room with shows as "Someone".
 */
const usePeopleNames = (workspaceId: string) => {
  const db = useClientDatabase()
  const { data } = useQuery(selectPeopleNames(db, { workspaceId }))

  return useMemo(() => {
    // useQuery keeps the last workspace's rows while the new query runs
    const rows = data.filter((row) => row.workspace_id === workspaceId)
    const namesById = new Map(rows.map((row) => [row.user_id, row.name ?? 'Someone']))
    return { namesById, nameOf: (userId: string | null) => (userId && namesById.get(userId)) || 'Someone' }
  }, [data, workspaceId])
}

export default usePeopleNames
