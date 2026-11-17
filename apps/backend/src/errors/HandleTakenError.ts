import AppError from './AppError.ts'

class HandleTakenError extends AppError {
  constructor() {
    super('handle_taken', 'Another organisation uses that handle. Choose another.')
  }
}

export default HandleTakenError
