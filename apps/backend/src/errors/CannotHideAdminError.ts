import AppError from './AppError.ts'

class CannotHideAdminError extends AppError {
  constructor() {
    super('cannot_hide_admin', 'You cannot hide an admin of a room or workspace you are in.')
  }
}

export default CannotHideAdminError
