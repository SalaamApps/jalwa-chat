import AppError from './AppError.ts'

class EditedElsewhereError extends AppError {
  override readonly status = 409

  constructor() {
    super('edited_elsewhere', 'This message was changed somewhere else first, so your edit was not saved.')
  }
}

export default EditedElsewhereError
