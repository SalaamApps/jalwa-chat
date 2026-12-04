import AppError from './AppError.ts'

class CannotChangeOwnerRoleError extends AppError {
  override readonly status = 409

  constructor() {
    super('cannot_change_owner_role', 'Owners are admins of every workspace. Stop them being an owner first.')
  }
}

export default CannotChangeOwnerRoleError
