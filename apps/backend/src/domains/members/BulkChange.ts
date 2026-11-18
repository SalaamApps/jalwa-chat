import type { RoomHistory } from '@jalwa/shared/rooms'

// A change to many people of one workspace at once
export type BulkChange = {
  workspaceId: string
  userIds: string[]
  addLabelIds: string[]
  removeLabelIds: string[]
  addRoomIds: string[]
  removeRoomIds: string[]
  // Of the rooms added
  roomHistory: RoomHistory
}
