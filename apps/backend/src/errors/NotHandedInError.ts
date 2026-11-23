import AppError from './AppError.ts'

class NotHandedInError extends AppError {
  override readonly status = 409

  constructor() {
    super('not_handed_in', 'Hand this task in by replying in your thread.')
  }
}

export default NotHandedInError
