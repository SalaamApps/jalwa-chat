import AppError from './AppError.ts'

class NotAllowedError extends AppError {
  constructor() {
    super('not_allowed', 'This change cannot be made.')
  }
}

export default NotAllowedError
