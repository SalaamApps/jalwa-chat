import { serve } from '@hono/node-server'

import config from './config.ts'
import createDatabase from './database/createDatabase.ts'
import migrateToLatest from './database/migrateToLatest.ts'
import createApp from './http/app.ts'
import createSmtpMailer from './infra/mailer/createSmtpMailer.ts'

const db = createDatabase(config.DATABASE_URL)
await migrateToLatest(db)

const mailer = createSmtpMailer({ smtpUrl: config.SMTP_URL, from: config.MAIL_FROM })

const app = createApp({ config, db, mailer })

const server = serve({ fetch: app.fetch, port: config.PORT }, (info) => {
  console.log(`[SERVER] Listening on port ${info.port}`)
})

const shutDown = () => {
  console.log('[SERVER] Shutting down')
  server.close(() => void db.destroy())
}

process.on('SIGTERM', shutDown)
process.on('SIGINT', shutDown)
