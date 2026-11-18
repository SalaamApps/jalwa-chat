import AppError from './AppError.ts'

class CannotHideAdminError extends AppError {
  override readonly status = 403

  constructor() {
    super('cannot_hide_admin', 'You cannot hide an admin of a room or workspace you are in.')
  }
}

export default CannotHideAdminError
