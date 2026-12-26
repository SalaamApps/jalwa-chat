import AppError from './AppError.ts'

class RoleInUseError extends AppError {
  override readonly status = 409

  constructor() {
    super('role_in_use', 'People or waiting invites have this role. Give them another first, or withdraw the invites.')
  }
}

export default RoleInUseError
