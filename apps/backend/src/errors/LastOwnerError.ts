import AppError from './AppError.ts'

class LastOwnerError extends AppError {
  override readonly status = 409

  constructor() {
    super('last_owner', 'You are the last owner of an organisation. Make someone else an owner first.')
  }
}

export default LastOwnerError
