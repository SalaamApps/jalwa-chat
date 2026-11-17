import config from '../config.ts'
import createDatabase from './createDatabase.ts'
import migrateToLatest from './migrateToLatest.ts'

const db = createDatabase(config.DATABASE_URL, { maxConnections: 1 })

try {
  await migrateToLatest(db)
} finally {
  await db.destroy()
}
