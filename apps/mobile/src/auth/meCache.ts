import { File, Paths } from 'expo-file-system'

import type { Me } from './SessionContext.tsx'

/**
 * The last `GET /me`, kept on the phone, since organisation and workspace names never sync and the app must show
 * them offline. Plain names only; the person's messages stay in the encrypted database. Deleted on sign-out.
 */
const fileOf = (userId: string) => new File(Paths.document, `me-${userId}.json`)

export const readCachedMe = (userId: string): Me | null => {
  const file = fileOf(userId)
  if (!file.exists) return null

  try {
    return JSON.parse(file.textSync()) as Me
  } catch {
    return null
  }
}

export const writeCachedMe = (userId: string, me: Me) => fileOf(userId).write(JSON.stringify(me))

export const deleteCachedMe = (userId: string) => {
  const file = fileOf(userId)
  if (file.exists) file.delete()
}
