import type { Action } from '@jalwa/shared/permissions/actions'
import type { RoomRole } from '@jalwa/shared/roles'
import type { RoomPostPermission } from '@jalwa/shared/rooms'
import { createContext, useContext } from 'react'

import type { MessageRow } from './useRoomExtras.ts'

export type RoomRow = {
  room_id: string
  workspace_id: string
  organisation_id: string
  kind: string
  name: string
  description: string | null
  post_permission: RoomPostPermission
  audience: string
  allow_forwarding: number
  auto_delete_hours: number | null
  delete_at: string | null
  joined: number
  label_ids: string | null
}

export type MemberRow = {
  user_id: string
  name: string | null
  title: string | null
  role: RoomRole
  runs_workspace: number
  label_ids: string | null
}

// What the right-hand panel shows: a thread, a task's private thread with one person, the room's details or its pins
export type Panel =
  { kind: 'thread'; rootId: string; threadUserId: string | null } | { kind: 'details' } | { kind: 'pins' } | null

type RoomContextValue = {
  room: RoomRow
  members: MemberRow[]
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
