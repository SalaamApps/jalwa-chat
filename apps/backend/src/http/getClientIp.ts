import { getConnInfo } from '@hono/node-server/conninfo'
import type { Context } from 'hono'

import type { AppEnv } from './app.ts'

// Behind a trusted proxy the first address in X-Forwarded-For is the client. Otherwise the header could be forged.
const getClientIp = (c: Context<AppEnv>): string => {
  if (c.var.config.TRUST_PROXY) {
    const forwardedFor = c.req.header('X-Forwarded-For')?.split(',')[0]?.trim()
    if (forwardedFor) return forwardedFor
  }

  try {
    return getConnInfo(c).remote.address ?? 'unknown'
  } catch {
    // app.request() in tests has no socket
    return 'unknown'
  }
}

export default getClientIp
