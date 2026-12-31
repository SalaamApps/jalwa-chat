import AppError from './AppError.ts'

class LastSupportAdminError extends AppError {
  override readonly status = 409

  constructor() {
    super('last_support_admin', 'Someone has to be told about support messages. Turn them on for another admin first.')
  }
}

export default LastSupportAdminError
