import AppError from './AppError.ts'

class EmailTakenError extends AppError {
  constructor() {
    super('email_taken', 'Another account already uses that email address.')
  }
}

export default EmailTakenError
