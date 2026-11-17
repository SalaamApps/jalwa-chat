import { Hono } from 'hono'
import { sql } from 'kysely'

import type { AppEnv } from '../app.ts'

const health = new Hono<AppEnv>().get('/', async (c) => {
  await sql`SELECT 1`.execute(c.var.db)
  return c.json({ status: 'ok' })
})

export default health
