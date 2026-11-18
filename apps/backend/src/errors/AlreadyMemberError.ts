import AppError from './AppError.ts'

class AlreadyMemberError extends AppError {
  override readonly status = 409

  constructor() {
    super('already_member', 'That person is already in this workspace.')
  }
}

export default AlreadyMemberError
