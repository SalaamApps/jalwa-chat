/**
 * The base of every named exception. `code` is stable and machine-readable: the HTTP layer sends it to the app, and
 * the upload layer records it on a rejected write. `message` is a plain sentence a person can read.
 */
class AppError extends Error {
  readonly code: string

  constructor(code: string, message: string, options?: ErrorOptions) {
    super(message, options)
    this.name = new.target.name
    this.code = code
  }
}

export default AppError
