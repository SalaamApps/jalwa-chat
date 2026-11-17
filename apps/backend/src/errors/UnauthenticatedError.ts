import AppError from './AppError.ts'

class UnauthenticatedError extends AppError {
  constructor() {
    super('unauthenticated', 'You are not signed in.')
  }
}

export default UnauthenticatedError
