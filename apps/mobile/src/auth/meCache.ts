import { Directory, File, Paths } from 'expo-file-system'

import type { Me } from './SessionContext.tsx'

/**
 * The last `GET /me`, kept on the phone, since organisation and workspace names never sync and the app must show
 * them offline. Holds names and the person's email; their messages stay in the encrypted database. Deleted on sign-out.
 */
const fileOf = (userId: string) => new File(Paths.document, `me-${userId}.json`)

const FILE_PATTERN = /^me-(.+)\.json$/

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

// Deletes the cached /me of every account but these, at launch, catching one a sign-out left behind
export const deleteCachedMeExcept = (userIds: string[]) => {
  for (const entry of new Directory(Paths.document).list()) {
    const userId = FILE_PATTERN.exec(entry.name)?.[1]
    if (entry instanceof File && userId && !userIds.includes(userId)) entry.delete()
  }
}
