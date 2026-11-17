import { Hono } from 'hono'
import type { Kysely } from 'kysely'

import type { Database } from '../database/types.ts'
import type { Mailer } from '../infra/mailer/Mailer.ts'
import errorToResponse from './errorToResponse.ts'
import health from './routes/health.ts'

export type AppDependencies = {
  db: Kysely<Database>
  mailer: Mailer
}

export type AppEnv = {
  Variables: AppDependencies
}

const createApp = ({ db, mailer }: AppDependencies) => {
  const app = new Hono<AppEnv>()

  app.use(async (c, next) => {
    c.set('db', db)
    c.set('mailer', mailer)
    await next()
  })

  app.onError(errorToResponse)
  app.notFound((c) => c.json({ error: { code: 'not_found', message: 'There is nothing at this address.' } }, 404))

  app.route('/health', health)

  return app
}

export default createApp
