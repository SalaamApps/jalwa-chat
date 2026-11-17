import AppError from './AppError.ts'

class UsernameTakenError extends AppError {
  constructor() {
    super('username_taken', 'Someone in this organisation already has that username. Choose another.')
  }
}

export default UsernameTakenError
