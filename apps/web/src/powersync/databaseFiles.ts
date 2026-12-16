// Each account's database is a file in the browser's private file system (OPFS), named after it
export const databaseFileNameOf = (databaseId: string) => `jalwa-${databaseId}.sqlite`

const DATABASE_FILE = /^jalwa-(.+?)\.sqlite/

// Waits between tries to delete a database just closed, as the worker lets go of its file a moment later, longer on a
// busy computer (about 4 s in all)
const DELETE_RETRY_DELAYS_MS = [250, 500, 1000, 2000]

// The database's file and its journals, saying whether any is left. One another tab still has open can't be deleted
// yet; the sweep at start does
const deleteFilesWhere = async (matches: (databaseId: string) => boolean) => {
  const root = await navigator.storage.getDirectory()
  let isAnyLeft = false
  for await (const name of root.keys()) {
    const databaseId = DATABASE_FILE.exec(name)?.[1]
    if (!databaseId || !matches(databaseId)) continue
    try {
      await root.removeEntry(name)
    } catch (error) {
      // A journal SQLite took away while the list was read
      if (error instanceof DOMException && error.name === 'NotFoundError') continue
      console.warn('[DATABASE] Could not delete a database file yet', name, error)
      isAnyLeft = true
    }
  }
  return isAnyLeft
}

export const deleteDatabaseFiles = async (databaseId: string) => {
  const matches = ($databaseId: string) => $databaseId === databaseId
  for (const delay of DELETE_RETRY_DELAYS_MS) {
    if (!(await deleteFilesWhere(matches))) return
    await new Promise((resolve) => setTimeout(resolve, delay))
  }
  await deleteFilesWhere(matches)
}

// At start, the databases of accounts signed out since, or of sessions signed in again
export const deleteDatabasesExcept = async (databaseIds: string[]) => {
  await deleteFilesWhere((databaseId) => !databaseIds.includes(databaseId))
}

// Safari's private windows keep no files, and say so only with an UnknownError the first time the page asks. A browser
// set to keep no site data refuses the same way
export const canKeepFiles = async () => {
  try {
    await navigator.storage.getDirectory()
    return true
  } catch {
    return false
  }
}
