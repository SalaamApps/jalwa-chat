import AppError from './AppError.ts'

class FileNotUploadedError extends AppError {
  constructor() {
    super('file_not_uploaded', 'The file has not finished uploading yet.')
  }
}

export default FileNotUploadedError
