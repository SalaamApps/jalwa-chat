import createConnector from '@jalwa/client/createConnector'
import schema from '@jalwa/client/schema'
import { PowerSyncDatabase, WASQLiteVFS } from '@powersync/web'

import request from '../api/request.ts'

/**
 * One local database per account, so signing in as someone else starts from nothing. It lives in the browser's private
 * file system (OPFS). Tabs share it: PowerSync keeps it in a shared worker where the browser has them (not Safari), and
 * elsewhere the tabs take turns with the file, which this VFS allows.
 */
const createDatabase = (userId: string) => {
  const db = new PowerSyncDatabase({
    schema,
    database: { dbFilename: `jalwa-${userId}.sqlite`, vfs: WASQLiteVFS.OPFSCoopSyncVFS },
  })
  void db.connect(createConnector(request))
  return db
}

export default createDatabase
