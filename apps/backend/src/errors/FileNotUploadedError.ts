import AppError from './AppError.ts'

class FileNotUploadedError extends AppError {
  override readonly status = 409

  constructor() {
    super('file_not_uploaded', 'The file has not finished uploading yet.')
  }
}

export default FileNotUploadedError
