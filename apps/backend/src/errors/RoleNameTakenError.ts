import AppError from './AppError.ts'

class RoleNameTakenError extends AppError {
  override readonly status = 409

  constructor() {
    super('role_name_taken', 'Another role has that name. Choose another.')
  }
}

export default RoleNameTakenError
