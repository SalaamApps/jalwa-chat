import createConnector from '@jalwa/client/createConnector'
import schema from '@jalwa/client/schema'
import { PowerSyncDatabase, WASQLiteVFS } from '@powersync/web'

import request from '../api/request.ts'
import { databaseFileNameOf } from './databaseFiles.ts'

/**
 * An account's database in the browser, encrypted with the key the backend gives an unlocked session, which is kept
 * only in memory. It lives in the browser's private file system (OPFS), one file per session. Tabs share it:
 * PowerSync keeps it in a shared worker where the browser has them (not Safari), and elsewhere the tabs take turns
 * with the file, which this VFS allows.
 */
const createDatabase = ({ databaseId, encryptionKey }: { databaseId: string; encryptionKey: string }) =>
  new PowerSyncDatabase({
    schema,
    database: { dbFilename: databaseFileNameOf(databaseId), vfs: WASQLiteVFS.OPFSCoopSyncVFS, encryptionKey },
  })

export const connectDatabase = (db: PowerSyncDatabase) => db.connect(createConnector(request))

export default createDatabase
