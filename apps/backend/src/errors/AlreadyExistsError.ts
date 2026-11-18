import AppError from './AppError.ts'

class AlreadyExistsError extends AppError {
  override readonly status = 409

  constructor() {
    super('already_exists', 'This message already has one.')
  }
}

export default AlreadyExistsError
