import type { Context } from 'hono'

import AppError from '../errors/AppError.ts'
import TooManyRequestsError from '../errors/TooManyRequestsError.ts'
import ValidationError from '../errors/ValidationError.ts'

/**
 * Turns any error thrown by a route into a response. Named exceptions keep their status, code and message. Anything
 * else is logged and answered with 500, without its details.
 */
const errorToResponse = (error: Error, c: Context) => {
  if (!(error instanceof AppError)) {
    console.error('[HTTP] Unexpected error', error)
    return c.json({ error: { code: 'internal_error', message: 'Something went wrong.' } }, 500)
  }

  if (error instanceof TooManyRequestsError) c.header('Retry-After', String(error.retryAfterSeconds))

  const issues = error instanceof ValidationError ? error.issues : undefined
  return c.json({ error: { code: error.code, message: error.message, issues } }, error.status)
}

export default errorToResponse
