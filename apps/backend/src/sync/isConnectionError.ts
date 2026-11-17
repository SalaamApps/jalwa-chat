// Postgres codes for a connection that failed or was closed, and Node's for a network that failed
const CONNECTION_ERROR_CODES = new Set([
  '57P01',
  '57P02',
  '57P03',
  'ECONNREFUSED',
  'ECONNRESET',
  'ETIMEDOUT',
  'EPIPE',
  'ENOTFOUND',
])

/**
 * Whether an error means the backend could not reach the database or file storage, rather than that the write was
 * wrong. Such a failure is not counted towards parking a write, since it is no fault of the write.
 */
const isConnectionError = (error: unknown): boolean => {
  if (typeof error !== 'object' || error === null) return false

  const code = 'code' in error ? String(error.code) : ''
  if (code.startsWith('08') || CONNECTION_ERROR_CODES.has(code)) return true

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
