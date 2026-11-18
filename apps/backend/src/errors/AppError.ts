import type { ContentfulStatusCode } from 'hono/utils/http-status'

/**
 * The base of every named exception. `code` is stable and machine-readable: the HTTP layer sends it to the app, and
 * the upload layer records it on a rejected write. `message` is a plain sentence a person can read.
 */
class AppError extends Error {
  readonly code: string
  // What a route answers with. A class that sets none still names a rule the request broke, so it is a 400.
  readonly status: ContentfulStatusCode = 400

  constructor(code: string, message: string, options?: ErrorOptions) {
    super(message, options)
    this.name = new.target.name
    this.code = code
  }
}

export default AppError
