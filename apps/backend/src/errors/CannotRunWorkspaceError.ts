import AppError from './AppError.ts'

class CannotRunWorkspaceError extends AppError {
  override readonly status = 409

  constructor(message = 'An account someone else looks after can’t be an admin or an owner.') {
    super('cannot_run_workspace', message)
  }
}

export default CannotRunWorkspaceError
