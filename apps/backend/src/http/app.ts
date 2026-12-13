import { UPLOAD_BATCH_MAX_BYTES } from '@jalwa/shared/uploads/UploadBatch'
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { cors } from 'hono/cors'
import type { Kysely } from 'kysely'

import type { Config } from '../loadConfig.ts'
import RequestTooLargeError from '../errors/RequestTooLargeError.ts'
import { REQUEST_BODY_MAX_BYTES } from '../limits.ts'
import type { Database } from '../database/types.ts'
import type { Mailer } from '../infra/mailer/Mailer.ts'
import type { PowerSyncTokens } from '../infra/powersync/createPowerSyncTokens.ts'
import type { FileStorage } from '../infra/storage/FileStorage.ts'
import type { TypingHub } from '../typing/createTypingHub.ts'
import errorToResponse from './errorToResponse.ts'
import { UNLOCK_PROOF_HEADER } from './requireSession.ts'
import auth from './routes/auth.ts'
import files from './routes/files.ts'
import health from './routes/health.ts'
import invites from './routes/invites.ts'
import labels from './routes/labels.ts'
import me from './routes/me.ts'
import messages from './routes/messages.ts'
import createOrganisationRoutes from './routes/organisations.ts'
import people from './routes/people.ts'
import appLinks from './routes/appLinks.ts'
import devices from './routes/devices.ts'
import createTypingRoutes from './routes/typing.ts'
import polls from './routes/polls.ts'
import push from './routes/push.ts'
import createProvisioningRoutes from './routes/provisioning.ts'
import createUpdatesRoutes from './routes/updates.ts'
import rooms from './routes/rooms.ts'
import sync from './routes/sync.ts'
import workspaces from './routes/workspaces.ts'

export type AppDependencies = {
  config: Config
  db: Kysely<Database>
  mailer: Mailer
  storage: FileStorage
  // Unset when POWERSYNC_PRIVATE_KEY is, and the token routes do not exist
  powerSyncTokens: PowerSyncTokens | null
  // Unset where there is no WebSocket server, as in tests that call the app directly
  typingHub?: TypingHub | null
}

export type AppEnv = {
  Variables: AppDependencies
}

const UPLOAD_PATH = '/sync/upload'

const throwRequestTooLarge = () => {
  throw new RequestTooLargeError()
}
const requestBodyLimit = bodyLimit({ maxSize: REQUEST_BODY_MAX_BYTES, onError: throwRequestTooLarge })
const uploadBodyLimit = bodyLimit({ maxSize: UPLOAD_BATCH_MAX_BYTES, onError: throwRequestTooLarge })

const createApp = ({ config, db, mailer, storage, powerSyncTokens, typingHub = null }: AppDependencies) => {
  const app = new Hono<AppEnv>()

  // Requests carry a bearer token and never a cookie, so letting the web app's origin read answers opens nothing to
  // other sites. First, so refusals and errors carry the headers too.
  if (config.WEB_ORIGIN) {
    app.use(
      cors({
        origin: config.WEB_ORIGIN,
        allowHeaders: ['Authorization', 'Content-Type', UNLOCK_PROOF_HEADER],
        maxAge: 60 * 60,
      }),
    ) // 1 hour
  }

  app.use(async (c, next) => {
    c.set('config', config)
    c.set('db', db)
    c.set('mailer', mailer)
    c.set('storage', storage)
    c.set('powerSyncTokens', powerSyncTokens)
    await next()
  })

  // Routes read the whole body into memory, so one very large request could run the process out of memory
  app.use((c, next) => (c.req.path === UPLOAD_PATH ? uploadBodyLimit : requestBodyLimit)(c, next))

  app.onError(errorToResponse)
  app.notFound((c) => c.json({ error: { code: 'not_found', message: 'There is nothing at this address.' } }, 404))

  app.route('/', appLinks)
  app.route('/health', health)
  app.route('/auth', auth)
  app.route('/me', me)
  app.route('/organisations', createOrganisationRoutes({ signup: config.SIGNUP }))
  app.route('/workspaces', workspaces)
  app.route('/rooms', rooms)
  app.route('/labels', labels)
  app.route('/invites', invites)
  app.route('/messages', messages)
  app.route('/files', files)
  app.route('/polls', polls)
  app.route('/people', people)
  app.route('/devices', devices)
  app.route('/push', push)
  if (typingHub) app.route('/typing', createTypingRoutes(typingHub, db))
  app.route('/sync', sync)
  app.route('/updates', createUpdatesRoutes({ publishKey: config.UPDATES_PUBLISH_KEY }))

  if (config.PROVISIONING_API_KEY) {
    app.route('/provisioning', createProvisioningRoutes({ apiKey: config.PROVISIONING_API_KEY }))
  }

  return app
}

export default createApp
