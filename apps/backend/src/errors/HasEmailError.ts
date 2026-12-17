import AppError from './AppError.ts'

class HasEmailError extends AppError {
  override readonly status = 409

  constructor() {
    super('has_email', 'Your account has its own email, which gets the email of unread messages.')
  }
}

export default HasEmailError
