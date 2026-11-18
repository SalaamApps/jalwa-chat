import AppError from './AppError.ts'

class InvalidThreadError extends AppError {
  override readonly status = 422

  constructor() {
    super('invalid_thread', 'This reply is not in a thread it can be in.')
  }
}

export default InvalidThreadError
