// Each account's database is a file in the browser's private file system (OPFS), named after it
export const databaseFileNameOf = (databaseId: string) => `jalwa-${databaseId}.sqlite`

const DATABASE_FILE = /^jalwa-(.+?)\.sqlite/

// The database's file and its journals. One another tab still has open can't be deleted yet; the sweep at start does
const deleteFilesWhere = async (matches: (databaseId: string) => boolean) => {
  const root = await navigator.storage.getDirectory()
  for await (const name of root.keys()) {
    const databaseId = DATABASE_FILE.exec(name)?.[1]
    if (!databaseId || !matches(databaseId)) continue
    try {
      await root.removeEntry(name)
    } catch (error) {
      console.warn('[DATABASE] Could not delete a database file yet', name, error)
    }
  }
}

export const deleteDatabaseFiles = (databaseId: string) => deleteFilesWhere(($databaseId) => $databaseId === databaseId)

// At start, the databases of accounts signed out since, or of sessions signed in again
export const deleteDatabasesExcept = (databaseIds: string[]) =>
  deleteFilesWhere((databaseId) => !databaseIds.includes(databaseId))
