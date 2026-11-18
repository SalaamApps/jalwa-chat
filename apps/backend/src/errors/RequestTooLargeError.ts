import AppError from './AppError.ts'

class RequestTooLargeError extends AppError {
  constructor() {
    super('request_too_large', 'The request is too large.')
  }
}

export default RequestTooLargeError
