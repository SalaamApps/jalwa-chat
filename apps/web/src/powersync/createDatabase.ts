import createConnector from '@jalwa/client/createConnector'
import schema from '@jalwa/client/schema'
import { PowerSyncDatabase } from '@powersync/web'

import request from '../api/request.ts'

// One local database per account, so signing in as someone else starts from nothing
const createDatabase = (userId: string) => {
  const db = new PowerSyncDatabase({
    schema,
    database: { dbFilename: `jalwa-${userId}.sqlite` },
  })
  void db.connect(createConnector(request))
  return db
}

export default createDatabase
