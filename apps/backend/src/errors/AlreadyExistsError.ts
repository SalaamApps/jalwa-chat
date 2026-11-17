import AppError from './AppError.ts'

class AlreadyExistsError extends AppError {
  constructor() {
    super('already_exists', 'This message already has one.')
  }
}

export default AlreadyExistsError
