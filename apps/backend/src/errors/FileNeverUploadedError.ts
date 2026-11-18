import AppError from './AppError.ts'

class FileNeverUploadedError extends AppError {
  override readonly status = 409

  constructor() {
    super('file_never_uploaded', 'The file never finished uploading. Attach it again.')
  }
}

export default FileNeverUploadedError
