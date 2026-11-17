import AppError from './AppError.ts'

class AlreadyMemberError extends AppError {
  constructor() {
    super('already_member', 'That person is already in this workspace.')
  }
}

export default AlreadyMemberError
