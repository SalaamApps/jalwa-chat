import { File, Paths } from 'expo-file-system'
import { useSyncExternalStore } from 'react'

/**
 * Each account's rooms with something unread, as last seen while it was open, for the account switcher, which can't
 * read a closed account's database. Kept in a file of its own, apart from the tokens in secure storage, as it changes
 * with every message.
 */
const file = new File(Paths.document, 'unread-rooms.json')

const read = (): Record<string, number> => {
  try {
    return file.exists ? (JSON.parse(file.textSync()) as Record<string, number>) : {}
  } catch {
    return {}
  }
}

let counts: Record<string, number> | null = null
const listeners = new Set<() => void>()

const countsNow = () => (counts ??= read())

const save = (next: Record<string, number>) => {
  counts = next
  file.write(JSON.stringify(next)).catch((error: unknown) => {
    console.warn('[SESSION] Could not save unread rooms', error)
  })
  for (const listener of listeners) listener()
}

export const rememberUnreadRooms = (userId: string, count: number) => {
  if (countsNow()[userId] !== count) save({ ...countsNow(), [userId]: count })
}

export const forgetUnreadRooms = (userId: string) => {
  if (!(userId in countsNow())) return
  const { [userId]: _forgotten, ...rest } = countsNow()
  save(rest)
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export const useUnreadRooms = () => useSyncExternalStore(subscribe, countsNow)
