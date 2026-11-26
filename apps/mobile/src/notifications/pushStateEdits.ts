/**
 * What a push needs to know without opening any account's database: each account's rooms with something unread, as
 * last seen while it was open, and which accounts are locked. The changes to it, as plain functions, so they can be
 * tested without the phone; `pushState.ts` keeps it.
 */
export type PushState = { unreadRoomIds: Record<string, string[]>; lockedUserIds: string[] }

export const EMPTY_PUSH_STATE: PushState = { unreadRoomIds: {}, lockedUserIds: [] }

export const unreadTotalOf = (state: PushState) =>
  Object.values(state.unreadRoomIds).reduce((total, roomIds) => total + roomIds.length, 0)

const sameIds = (first: string[] | undefined, second: string[]) =>
  first?.length === second.length && first.every((id, index) => id === second[index])

// Each returns the state itself when nothing changes, so nothing is saved

export const withUnreadRooms = (state: PushState, userId: string, roomIds: string[]): PushState => {
  const sorted = [...roomIds].sort()
  return sameIds(state.unreadRoomIds[userId], sorted)
    ? state
    : { ...state, unreadRoomIds: { ...state.unreadRoomIds, [userId]: sorted } }
}

// Only for an account the app has opened on this phone: one signed out may still get pushes until its session ends
export const withPushRoom = (state: PushState, userId: string, roomId: string): PushState => {
  const roomIds = state.unreadRoomIds[userId]
  return !roomIds || roomIds.includes(roomId)
    ? state
    : { ...state, unreadRoomIds: { ...state.unreadRoomIds, [userId]: [...roomIds, roomId].sort() } }
}

export const withLockedAccounts = (state: PushState, userIds: string[]): PushState => {
  const sorted = [...userIds].sort()
  return sameIds(state.lockedUserIds, sorted) ? state : { ...state, lockedUserIds: sorted }
}

export const withoutAccount = (state: PushState, userId: string): PushState => {
  const { [userId]: _forgotten, ...unreadRoomIds } = state.unreadRoomIds
  return { unreadRoomIds, lockedUserIds: state.lockedUserIds.filter((lockedUserId) => lockedUserId !== userId) }
}
