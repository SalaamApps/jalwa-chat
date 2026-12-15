import { Directory, File, Paths } from 'expo-file-system'
import { Image } from 'expo-image'

/**
 * Where a person's files wait on the phone until they reach storage, kept apart per account and deleted with its
 * database on sign-out. In documents rather than the cache, so the system never clears one still to go.
 */
export const pendingDirectoryOf = (userId: string) => new Directory(Paths.document, 'pending-files', userId)

/** Where a person's voice notes record, and wait as drafts, inside their pending folder so signing out deletes them. */
export const voiceDraftDirectoryOf = (userId: string) => new Directory(pendingDirectoryOf(userId), 'voice')

// The files waiting of every account but these, removed at launch with their databases
export const deletePendingFilesExcept = (userIds: string[]) => {
  const root = new Directory(Paths.document, 'pending-files')
  if (!root.exists) return
  for (const entry of root.list()) {
    if (entry instanceof Directory && !userIds.includes(entry.name)) entry.delete()
  }
}

export const deletePendingFiles = (userId: string) => {
  const directory = pendingDirectoryOf(userId)
  if (directory.exists) directory.delete()
}

// Files downloaded to open or share, and those sent from this phone once uploaded, by their stored file's id. The
// system may clear them, and they download again.
const cachedDirectoryOf = (fileId: string) => new Directory(Paths.cache, 'files', fileId)

/** A file on the phone under its own name, so a share or preview shows that name; null when it isn't here. */
export const cachedFileOf = (fileId: string, name: string) => {
  const file = new File(cachedDirectoryOf(fileId), safeNameOf(name))
  return file.exists ? file : null
}

// A file's name as it can be saved: no slashes, and never empty
export const safeNameOf = (name: string) => name.replace(/[/\\:]/g, '_').trim() || 'file'

/** Keeps a file just uploaded in the cache under its stored id, so its sender opens it without downloading it. */
export const keepUploadedFile = async (pending: File, fileId: string, name: string) => {
  const directory = cachedDirectoryOf(fileId)
  directory.create({ intermediates: true, idempotent: true })
  const kept = new File(directory, safeNameOf(name))
  if (kept.exists) kept.delete()
  await pending.move(kept)
}

/**
 * Downloads a file into the cache from a signed URL, unless it is there already. It lands under a temporary name and
 * takes its own once whole, so a download cut short is never taken for the file.
 */
export const downloadFile = async (fileId: string, name: string, url: string) => {
  const cached = cachedFileOf(fileId, name)
  if (cached) return cached
  const directory = cachedDirectoryOf(fileId)
  directory.create({ intermediates: true, idempotent: true })
  const partial = await File.downloadFileAsync(url, new File(directory, '.partial'), { idempotent: true })
  const whole = new File(directory, safeNameOf(name))
  await partial.move(whole)
  return whole
}

// A picked file's size, or null when the system can't say
export const sizeOf = (uri: string) => {
  try {
    return new File(uri).size
  } catch {
    return null
  }
}

// What a folder holds, in bytes, with everything in folders within it
const sizeOfDirectory = (directory: Directory): number =>
  directory.exists
    ? directory
        .list()
        .reduce((total, entry) => total + (entry instanceof Directory ? sizeOfDirectory(entry) : entry.size), 0)
    : 0

/** How much room downloaded files take, which the system may clear and which download again when opened. */
export const downloadsSize = () => sizeOfDirectory(new Directory(Paths.cache, 'files'))

/** Clears downloaded files, and the photos and videos kept to show, which download again when next seen. */
export const clearDownloads = async () => {
  const directory = new Directory(Paths.cache, 'files')
  if (directory.exists) directory.delete()
  await Image.clearDiskCache()
}
