import { serve } from '@hono/node-server'

import config from './config.ts'
import createApp from './http/app.ts'

const app = createApp()

serve({ fetch: app.fetch, port: config.PORT }, (info) => {
  console.log(`[SERVER] Listening on port ${info.port}`)
})
