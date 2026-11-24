import type { Action } from '@jalwa/shared/permissions/actions'
import { createContext, useContext } from 'react'

import type { MessageRow } from '@jalwa/client/queries/selectRoomMessages'
import type { RoomMemberRow } from '@jalwa/client/queries/selectRoomMembers'
import type { RoomRow } from '@jalwa/client/queries/selectRoom'

export type { RoomRow } from '@jalwa/client/queries/selectRoom'
export type { RoomMemberRow as MemberRow } from '@jalwa/client/queries/selectRoomMembers'

// What the right-hand panel shows: a thread, a task's private thread with one person, the room's details or its pins
export type Panel =
  { kind: 'thread'; rootId: string; threadUserId: string | null } | { kind: 'details' } | { kind: 'pins' } | null

type RoomContextValue = {
  room: RoomRow
  members: RoomMemberRow[]
  userId: string
  nameOf: (userId: string | null) => string
  canInRoom: (action: Action) => boolean
  setPanel: (panel: Panel) => void
  // The message the room's composer replies to, quoting it
  quoting: MessageRow | null
  setQuoting: (message: MessageRow | null) => void
}

export const RoomContext = createContext<RoomContextValue | null>(null)

// The open room, its members and what the person may do in it
export const useRoom = () => {
  const room = useContext(RoomContext)
  if (!room) throw new Error('useRoom needs a RoomContext')
  return room
}
