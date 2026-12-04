import AppError from './AppError.ts'

class CannotRunWorkspaceError extends AppError {
  override readonly status = 409

  constructor() {
    super(
      'cannot_run_workspace',
      'An account your organisation manages, or one someone else looks after, can’t be an admin or an owner.',
    )
  }
}

export default CannotRunWorkspaceError
