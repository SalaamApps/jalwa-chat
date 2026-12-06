import AppError from './AppError.ts'

class UpdateFilesMissingError extends AppError {
  override readonly status = 422

  constructor(missingCount: number) {
    super('update_files_missing', `${missingCount} of the update’s files have not been uploaded.`)
  }
}

export default UpdateFilesMissingError
