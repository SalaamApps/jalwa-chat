import AppError from './AppError.ts'

class InvalidCredentialsError extends AppError {
  override readonly status = 401

  constructor() {
    super('invalid_credentials', 'The organisation, username or password is wrong.')
  }
}

export default InvalidCredentialsError
