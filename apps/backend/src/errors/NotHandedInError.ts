import AppError from './AppError.ts'

class NotHandedInError extends AppError {
  override readonly status = 409

  constructor() {
    super('not_handed_in', 'Send your work in your thread before you hand this task in.')
  }
}

export default NotHandedInError
