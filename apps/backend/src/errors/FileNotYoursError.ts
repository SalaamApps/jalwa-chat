import AppError from './AppError.ts'

class FileNotYoursError extends AppError {
  constructor() {
    super('file_not_yours', 'That file was uploaded by someone else.')
  }
}

export default FileNotYoursError
