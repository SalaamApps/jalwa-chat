import AppError from './AppError.ts'

class ManagedAccountError extends AppError {
  override readonly status = 403

  constructor() {
    super('managed_account', 'Your organisation manages this account. Ask an admin to delete it.')
  }
}

export default ManagedAccountError
