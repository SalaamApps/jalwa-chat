import AppError from './AppError.ts'

class UnauthenticatedError extends AppError {
  override readonly status = 401

  constructor() {
    super('unauthenticated', 'You are not signed in.')
  }
}

export default UnauthenticatedError
