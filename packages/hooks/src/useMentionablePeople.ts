import type { RoomMemberRow } from '@jalwa/client/queries/selectRoomMembers'
import selectWorkspaceAdmins from '@jalwa/client/queries/selectWorkspaceAdmins'
import { useQuery } from '@powersync/react'
import { useMemo } from 'react'

import useClientDatabase from './useClientDatabase.ts'

type MentionablePerson = Pick<RoomMemberRow, 'user_id' | 'name' | 'title'>

type UseMentionablePeople = {
  workspaceId: string
  members: MentionablePerson[]
  // A support conversation, whose admins answer without joining
  isSupport: boolean
}

/**
 * Who a message in a room can mention, kept live: the room's members, and in a support conversation every admin of the
 * workspace too, so anyone can call on one by name, as the backend records.
 */
const useMentionablePeople = ({ workspaceId, members, isSupport }: UseMentionablePeople): MentionablePerson[] => {
  const db = useClientDatabase()
  const { data } = useQuery(selectWorkspaceAdmins(db, { workspaceId }))

  return useMemo(() => {
    if (!isSupport) return members

    const memberIds = new Set(members.map((member) => member.user_id))
    // useQuery keeps the last workspace's rows while the new query runs
    const admins = data
      .filter((admin) => admin.workspace_id === workspaceId && !memberIds.has(admin.user_id))
      .map((admin) => ({ user_id: admin.user_id, name: admin.name, title: null }))
    return [...members, ...admins]
  }, [data, workspaceId, members, isSupport])
}

export default useMentionablePeople
