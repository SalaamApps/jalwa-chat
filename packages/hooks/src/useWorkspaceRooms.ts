import selectWorkspaceRooms from '@jalwa/client/queries/selectWorkspaceRooms'
import type { RoomKind } from '@jalwa/shared/rooms'
import { useQuery } from '@powersync/react'
import { useMemo } from 'react'

import useClientDatabase from './useClientDatabase.ts'

type UseWorkspaceRooms = { workspaceId: string; kind?: RoomKind; isJoined?: boolean }

// A workspace's rooms the device holds, by name, to pick from in a form, kept live
const useWorkspaceRooms = ({ workspaceId, kind, isJoined }: UseWorkspaceRooms) => {
  const db = useClientDatabase()
  const { data, isLoading, error } = useQuery(selectWorkspaceRooms(db, { workspaceId, kind, isJoined }))
  // useQuery keeps the last workspace's rows while the new query runs
  const rooms = useMemo(() => data.filter((room) => room.workspace_id === workspaceId), [data, workspaceId])
  return { rooms, isLoading, error }
}

export default useWorkspaceRooms
