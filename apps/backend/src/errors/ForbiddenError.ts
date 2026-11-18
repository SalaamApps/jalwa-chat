import AppError from './AppError.ts'

class ForbiddenError extends AppError {
  override readonly status = 403

  constructor() {
    super('forbidden', 'You are not allowed to do that.')
  }
}

export default ForbiddenError
