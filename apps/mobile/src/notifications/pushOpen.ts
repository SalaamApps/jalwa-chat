import { useSyncExternalStore } from 'react'

import type { PushData } from './pushData.ts'

/**
 * A tapped push waiting to open its room, once its account is open and unlocked; and the room on screen, whose pushes
 * don't show while it is.
 */
let pending: PushData | null = null
let roomOnScreen: Room | null = null
const listeners = new Set<() => void>()

export const openFromPush = (data: PushData) => {
  pending = data
  for (const listener of listeners) listener()
}

export const takePendingOpen = (userId: string) => {
  if (pending?.userId !== userId) return null
  const taken = pending
  pending = null
  for (const listener of listeners) listener()
  return taken
}

export const usePendingOpen = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    () => pending,
  )

type Room = { userId: string; roomId: string }

export const setRoomOnScreen = (room: Room) => {
  roomOnScreen = room
}

export const isRoomOnScreen = ({ userId, roomId }: Room) =>
  roomOnScreen?.userId === userId && roomOnScreen.roomId === roomId

// Only the room itself clears it, as a room opened over another shows before the one under it knows it's covered
export const clearRoomOnScreen = (room: Room) => {
  if (isRoomOnScreen(room)) roomOnScreen = null
}
