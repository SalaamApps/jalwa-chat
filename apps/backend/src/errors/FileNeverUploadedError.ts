import AppError from './AppError.ts'

class FileNeverUploadedError extends AppError {
  constructor() {
    super('file_never_uploaded', 'The file never finished uploading. Attach it again.')
  }
}

export default FileNeverUploadedError
