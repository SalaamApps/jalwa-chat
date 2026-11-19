import AppError from './AppError.ts'

class ManagedAccountError extends AppError {
  override readonly status = 403

  constructor(message = 'Your organisation manages this account. Ask an admin to delete it.') {
    super('managed_account', message)
  }
}

export default ManagedAccountError
