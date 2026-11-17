import { getConnInfo } from '@hono/node-server/conninfo'
import type { Context } from 'hono'

import type { AppEnv } from './app.ts'

/**
 * Each proxy appends the address it received the request from to X-Forwarded-For, so the client is the entry
 * TRUSTED_PROXY_COUNT places from the right. Entries further left were sent by the client and can be forged.
 *
 * With one proxy, `X-Forwarded-For: 1.1.1.1, 203.0.113.9` means the client sent `1.1.1.1` and the proxy saw the
 * request come from `203.0.113.9`.
 */
const getClientIp = (c: Context<AppEnv>): string => {
  const trustedProxyCount = c.var.config.TRUSTED_PROXY_COUNT

  if (trustedProxyCount > 0) {
    const forwardedFor = (c.req.header('X-Forwarded-For') ?? '').split(',').map((entry) => entry.trim())
    const clientIp = forwardedFor.length >= trustedProxyCount ? forwardedFor.at(-trustedProxyCount) : undefined
    if (clientIp) return clientIp
  }

  try {
    return getConnInfo(c).remote.address ?? 'unknown'
  } catch {
    // app.request() in tests has no socket
    return 'unknown'
  }
}

export default getClientIp
