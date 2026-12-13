import { serve } from '@hono/node-server'

import { WebSocketServer } from 'ws'

import config from './config.ts'
import createDatabase from './database/createDatabase.ts'
import migrateToLatest from './database/migrateToLatest.ts'
import createApp from './http/app.ts'
import createSmtpMailer from './infra/mailer/createSmtpMailer.ts'
import createPushSender from './infra/push/createPushSender.ts'
import createPowerSyncTokens from './infra/powersync/createPowerSyncTokens.ts'
import createS3Storage from './infra/storage/createS3Storage.ts'
import ensureRecurringJobs from './jobs/ensureRecurringJobs.ts'
import startWorker from './jobs/startWorker.ts'
import createTypingHub from './typing/createTypingHub.ts'

const db = createDatabase(config.DATABASE_URL)
await migrateToLatest(db)

const mailer = createSmtpMailer({
  smtpUrl: config.SMTP_URL,
  from: config.MAIL_FROM,
  replyTo: config.SUPPORT_EMAIL,
})

const { storage, ensureBucket } = createS3Storage({
  endpoint: config.S3_ENDPOINT,
  publicEndpoint: config.S3_PUBLIC_ENDPOINT,
  region: config.S3_REGION,
  bucket: config.S3_BUCKET,
  accessKeyId: config.S3_ACCESS_KEY_ID,
  secretAccessKey: config.S3_SECRET_ACCESS_KEY,
  forcePathStyle: config.S3_FORCE_PATH_STYLE,
})
if (config.S3_CREATE_BUCKET) await ensureBucket({ webOrigin: config.WEB_ORIGIN && new URL(config.WEB_ORIGIN).origin })

const powerSyncTokens = config.POWERSYNC_PRIVATE_KEY
  ? createPowerSyncTokens({ privateKey: config.POWERSYNC_PRIVATE_KEY, audience: config.POWERSYNC_AUDIENCE })
  : null
if (!powerSyncTokens) console.warn('[SERVER] POWERSYNC_PRIVATE_KEY is not set, so devices cannot connect to PowerSync')

const push = createPushSender({
  apns:
    config.APNS_KEY && config.APNS_KEY_ID && config.APNS_TEAM_ID && config.APNS_BUNDLE_ID
      ? {
          key: config.APNS_KEY,
          keyId: config.APNS_KEY_ID,
          teamId: config.APNS_TEAM_ID,
          bundleId: config.APNS_BUNDLE_ID,
          sandbox: config.APNS_SANDBOX,
        }
      : null,
  fcmServiceAccount: config.FCM_SERVICE_ACCOUNT ?? null,
  secretKey: config.SECRET_KEY,
})

const typingHub = createTypingHub(db)
const app = createApp({ config, db, mailer, storage, powerSyncTokens, typingHub })

await ensureRecurringJobs(db)
const stopWorker = startWorker({
  db,
  mailer,
  storage,
  push,
  alertEmail: config.ALERT_EMAIL ?? null,
  linkUrl: config.LINK_URL ?? null,
})

// Typing events are small, so a large frame is refused before it is read
const websocketServer = new WebSocketServer({ noServer: true, maxPayload: 4 * 1024 })
const server = serve({ fetch: app.fetch, port: config.PORT, websocket: { server: websocketServer } }, (info) => {
  console.log(`[SERVER] Listening on port ${info.port}`)
})

const shutDown = async () => {
  console.log('[SERVER] Shutting down')

  // An open socket holds server.close() back until it ends, and phones keep the typing socket open
  for (const client of websocketServer.clients) client.close(1001, 'Server restarting')
  // The worker stops taking jobs now, rather than once every request has finished
  await Promise.all([new Promise((resolve) => server.close(resolve)), stopWorker()])
  await db.destroy()
}

process.on('SIGTERM', () => void shutDown())
process.on('SIGINT', () => void shutDown())
