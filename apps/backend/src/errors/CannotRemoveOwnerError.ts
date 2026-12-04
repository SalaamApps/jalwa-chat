import AppError from './AppError.ts'

class CannotRemoveOwnerError extends AppError {
  override readonly status = 409

  constructor() {
    super('cannot_remove_owner', 'Owners are in every workspace. Stop them being an owner first.')
  }
}

export default CannotRemoveOwnerError
