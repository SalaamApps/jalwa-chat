import AppError from './AppError.ts'

class EmailTakenError extends AppError {
  override readonly status = 409

  constructor() {
    super('email_taken', 'Another account already uses that email address.')
  }
}

export default EmailTakenError
