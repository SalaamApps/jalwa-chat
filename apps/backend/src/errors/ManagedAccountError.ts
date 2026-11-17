import AppError from './AppError.ts'

class ManagedAccountError extends AppError {
  constructor() {
    super('managed_account', 'Your organisation manages this account. Ask an admin to delete it.')
  }
}

export default ManagedAccountError
