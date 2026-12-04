import AppError from './AppError.ts'

class MainAccountUnavailableError extends AppError {
  override readonly status = 409

  constructor() {
    super(
      'main_account_unavailable',
      'The person who looks after this account has left or is suspended. Choose someone else to look after it first.',
    )
  }
}

export default MainAccountUnavailableError
