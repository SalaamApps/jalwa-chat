import AppError from './AppError.ts'

class ForbiddenError extends AppError {
  constructor() {
    super('forbidden', 'You are not allowed to do that.')
  }
}

export default ForbiddenError
