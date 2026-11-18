import AppError from './AppError.ts'

class TooManyRequestsError extends AppError {
  override readonly status = 429
  readonly retryAfterSeconds: number

  constructor(retryAfterSeconds: number) {
    super('too_many_requests', 'There have been too many attempts. Try again later.')
    this.retryAfterSeconds = retryAfterSeconds
  }
}

export default TooManyRequestsError
