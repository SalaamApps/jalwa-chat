import AppError from './AppError.ts'

class CannotRemoveOwnerError extends AppError {
  override readonly status = 409

  constructor() {
    super('cannot_remove_owner', 'Owners are in every workspace. Make them a member of the organisation first.')
  }
}

export default CannotRemoveOwnerError
