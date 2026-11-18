import AppError from './AppError.ts'

class PrivateThreadError extends AppError {
  override readonly status = 422

  constructor() {
    super('private_thread', 'This cannot be done in a private reply.')
  }
}

export default PrivateThreadError
