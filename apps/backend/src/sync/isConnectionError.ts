// Postgres codes for a connection that failed, was closed or was refused for lack of room, and Node's for a network
// that failed
const CONNECTION_ERROR_CODES = new Set([
  '57P01',
  '57P02',
  '57P03',
  '53300',
  'ECONNREFUSED',
  'ECONNRESET',
  'ETIMEDOUT',
  'EPIPE',
  'ENOTFOUND',
])

const PG_CONNECTION_MESSAGES = [
  'Connection terminated',
  'timeout exceeded when trying to connect',
  'Client has encountered a connection error',
]

/**
 * Whether an error means the backend could not reach the database or file storage, rather than that the write was
 * wrong. Such a failure is not counted towards parking a write, since it is no fault of the write.
 */
const isConnectionError = (error: unknown): boolean => {
  if (typeof error !== 'object' || error === null) return false

  const code = 'code' in error ? String(error.code) : ''
  if (code.startsWith('08') || CONNECTION_ERROR_CODES.has(code)) return true

  // node-postgres throws these without a code when a connection drops or the pool has none free in time
  const message = 'message' in error ? String(error.message) : ''
  if (PG_CONNECTION_MESSAGES.some((text) => message.includes(text))) return true

  // An S3 error the service answered with a 5xx, or a request that timed out on its way
  const status =
    '$metadata' in error &&
    typeof error.$metadata === 'object' &&
    error.$metadata &&
    'httpStatusCode' in error.$metadata
      ? Number(error.$metadata.httpStatusCode)
      : 0
  if (status >= 500) return true

  return 'name' in error && (error.name === 'TimeoutError' || error.name === 'RequestTimeout')
}

export default isConnectionError
