import AppError from './AppError.ts'

class IdConflictError extends AppError {
  override readonly status = 409

  constructor() {
    super('id_conflict', 'Something else already uses this id.')
  }
}

export default IdConflictError
