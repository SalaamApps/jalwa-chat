import AppError from './AppError.ts'

class FileTooLargeError extends AppError {
  constructor() {
    super('file_too_large', 'That file is too large.')
  }
}

export default FileTooLargeError
