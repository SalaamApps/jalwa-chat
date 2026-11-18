import AppError from './AppError.ts'

class InvalidThreadError extends AppError {
  constructor() {
    super('invalid_thread', 'This reply is not in a thread it can be in.')
  }
}

export default InvalidThreadError
