import AppError from './AppError.ts'

class InvalidCredentialsError extends AppError {
  constructor() {
    super('invalid_credentials', 'The organisation, username or password is wrong.')
  }
}

export default InvalidCredentialsError
