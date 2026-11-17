import { Hono } from 'hono'
import type { Kysely } from 'kysely'

import type { Database } from '../database/types.ts'
import errorToResponse from './errorToResponse.ts'
import health from './routes/health.ts'

export type AppEnv = {
  Variables: {
    db: Kysely<Database>
  }
}

type CreateAppOptions = {
  db: Kysely<Database>
}

const createApp = ({ db }: CreateAppOptions) => {
  const app = new Hono<AppEnv>()

  app.use(async (c, next) => {
    c.set('db', db)
    await next()
  })

  app.onError(errorToResponse)
  app.notFound((c) => c.json({ error: { code: 'not_found', message: 'There is nothing at this address.' } }, 404))

  app.route('/health', health)

  return app
}

export default createApp
