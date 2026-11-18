import AppError from './AppError.ts'

class FileAlreadyAttachedError extends AppError {
  override readonly status = 409

  constructor() {
    super('file_already_attached', 'That file is already attached to a message.')
  }
}

export default FileAlreadyAttachedError
