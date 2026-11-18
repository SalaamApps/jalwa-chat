import AppError from './AppError.ts'

class UsernameTakenError extends AppError {
  override readonly status = 409

  constructor() {
    super('username_taken', 'Someone in this organisation already has that username. Choose another.')
  }
}

export default UsernameTakenError
