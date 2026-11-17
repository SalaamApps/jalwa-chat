import { Hono } from 'hono'

import health from './routes/health.ts'

const createApp = () => {
  const app = new Hono()

  app.route('/health', health)

  return app
}

export default createApp
