import selectRoom, { type RoomRow } from '@jalwa/client/queries/selectRoom'
import selectRoomMembers from '@jalwa/client/queries/selectRoomMembers'
import selectSupportConversation from '@jalwa/client/queries/selectSupportConversation'
import { RoomAudience, RoomKind, RoomPostPermission } from '@jalwa/shared/rooms'
import { useQuery } from '@powersync/react'
import { useMemo } from 'react'

import useClientDatabase from './useClientDatabase.ts'

type UseRoomAndMembers = {
  roomId: string
  // The workspace's organisation, for a support conversation, whose row does not say it
  organisationId: string
}

/**
 * A room and its members, kept live. An admin's room list never holds a support conversation, which they open from the
 * inbox, so one stands in for its room. room is null while loading or when the device holds neither.
 */
const useRoomAndMembers = ({ roomId, organisationId }: UseRoomAndMembers) => {
  const db = useClientDatabase()
  const roomQuery = useQuery(selectRoom(db, { roomId }))
  const supportQuery = useQuery(selectSupportConversation(db, { roomId }))
  const memberQuery = useQuery(selectRoomMembers(db, { roomId }))

  // useQuery keeps the last room's rows while the new queries run, so each is matched to this room
  const userRoom = roomQuery.data.find((row) => row.room_id === roomId)
  const support = supportQuery.data.find((row) => row.room_id === roomId)
  const room = useMemo((): RoomRow | null => {
    if (userRoom) return userRoom
    if (!support) return null
    return {
      id: support.id,
      user_id: null,
      room_id: support.room_id,
      workspace_id: support.workspace_id,
      organisation_id: organisationId,
      kind: RoomKind.support,
      name: 'Support',
      description: null,
      post_permission: RoomPostPermission.everyone,
      audience: RoomAudience.selected,
      allow_forwarding: 0,
      members_hidden: 0,
      auto_delete_hours: null,
      delete_at: null,
      joined: 1,
      label_ids: null,
      created_at: null,
      created_by_user_id: null,
    }
  }, [userRoom, support, organisationId])
  const members = useMemo(
    () => memberQuery.data.filter((member) => member.room_id === roomId),
    [memberQuery.data, roomId],
  )

  return {
    room,
    // Who the conversation is with, when a support conversation stands in for the room, to name it after them
    supportUserId: !userRoom && support ? support.user_id : null,
    members,
    isLoading: roomQuery.isLoading || supportQuery.isLoading || memberQuery.isLoading,
    error: roomQuery.error ?? supportQuery.error ?? memberQuery.error,
  }
}

export default useRoomAndMembers
