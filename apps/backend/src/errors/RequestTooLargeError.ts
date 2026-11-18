import AppError from './AppError.ts'

class RequestTooLargeError extends AppError {
  override readonly status = 413

  constructor() {
    super('request_too_large', 'The request is too large.')
  }
}

export default RequestTooLargeError
