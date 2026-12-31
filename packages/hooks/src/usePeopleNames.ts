import selectPeopleNames from '@jalwa/client/queries/selectPeopleNames'
import selectWorkspaceAdmins from '@jalwa/client/queries/selectWorkspaceAdmins'
import { useQuery } from '@powersync/react'
import { useMemo } from 'react'

import useClientDatabase from './useClientDatabase.ts'

/**
 * Everyone's name the device knows in a workspace, from the member rows of the rooms it holds, kept live, to pick
 * people from. nameOf also names the workspace's admins, whom a support conversation can mention without them being in
 * it. Anyone else the device shares no room with shows as "Someone".
 */
const usePeopleNames = (workspaceId: string) => {
  const db = useClientDatabase()
  const { data } = useQuery(selectPeopleNames(db, { workspaceId }))
  const { data: admins } = useQuery(selectWorkspaceAdmins(db, { workspaceId }))

  return useMemo(() => {
    // useQuery keeps the last workspace's rows while the new query runs
    const rows = data.filter((row) => row.workspace_id === workspaceId)
    const namesById = new Map(rows.map((row) => [row.user_id, row.name ?? 'Someone']))
    const adminNamesById = new Map(
      admins.flatMap((admin) =>
        admin.workspace_id === workspaceId && admin.name ? [[admin.user_id, admin.name]] : [],
      ),
    )
    return {
      namesById,
      nameOf: (userId: string | null) => (userId && (namesById.get(userId) ?? adminNamesById.get(userId))) || 'Someone',
    }
  }, [data, admins, workspaceId])
}

export default usePeopleNames
