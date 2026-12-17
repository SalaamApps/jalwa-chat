import type { MessageActionId } from '@jalwa/client/messageActionsOf'
import type { RoomRow } from '@jalwa/client/queries/selectRoom'
import type { RoomMemberRow } from '@jalwa/client/queries/selectRoomMembers'
import type { ReceiptSeqs } from '@jalwa/client/tickOf'
import type { MessageRow } from '@jalwa/client/queries/selectRoomMessages'
import type { RoomExtras } from '@jalwa/hooks/useRoomExtras'
import type { Action } from '@jalwa/shared/permissions/actions'
import { createContext, useContext } from 'react'

export type { RoomRow } from '@jalwa/client/queries/selectRoom'
export type { RoomMemberRow as MemberRow } from '@jalwa/client/queries/selectRoomMembers'

// What shows beside the room: a thread, or a task's private thread with one person, or the room's details
export type Panel = { kind: 'thread'; rootId: string; threadUserId: string | null } | { kind: 'details' } | null

// A message being edited, in the composer of the room or of the thread it is in
export type Editing = { messageId: string; content: string; editBaseAt: string | null; threadId: string | null }

type Receipt = { user_id: string; read_seq: number | null; received_seq: number | null }

type RoomContextValue = {
  room: RoomRow
  members: RoomMemberRow[]
  // The same, by user id, as each message looks up its author
  membersById: ReadonlyMap<string, RoomMemberRow>
  userId: string
  nameOf: (userId: string | null) => string
  // Who sent a message this browser has loaded, for a file shown away from its message
  extras: RoomExtras
  receipts: Receipt[]
  // How far everyone else has read, lowest first, for each of the person's own messages' ticks
  receiptSeqs: ReceiptSeqs
  canInRoom: (action: Action) => boolean
  canPost: boolean
  // May delete their own messages, which a read-only organisation takes away
  canDeleteOwn: boolean
  canSendFiles: boolean
  panel: Panel
  setPanel: (panel: Panel) => void
  // The message the room's composer replies to, quoting it; a thread's composer never quotes
  quote: MessageRow | null
  setQuote: (message: MessageRow | null) => void
  editing: Editing | null
  setEditing: (editing: Editing | null) => void
  highlightedId: string | null
  // Scrolls to a message, bringing in older pages until it is shown
  jumpTo: (messageId: string) => void
  onAction: (id: MessageActionId, message: MessageRow) => void
  // A clicked hashtag's tag; with none, tags show as plain text
  onHashtag?: (tag: string) => void
}

export const RoomContext = createContext<RoomContextValue | null>(null)

// The open room, its members, what the person may do in it, and what its messages share
export const useRoom = () => {
  const room = useContext(RoomContext)
  if (!room) throw new Error('useRoom needs a RoomContext')
  return room
}
