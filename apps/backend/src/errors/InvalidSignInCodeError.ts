import AppError from './AppError.ts'

class InvalidSignInCodeError extends AppError {
  constructor() {
    super('invalid_sign_in_code', 'That code is wrong or has expired. Ask for a new one.')
  }
}

export default InvalidSignInCodeError
