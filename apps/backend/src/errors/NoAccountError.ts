import AppError from './AppError.ts'

class NoAccountError extends AppError {
  override readonly status = 403

  constructor() {
    super(
      'no_account',
      'No Jalwa account uses this address. Ask your organisation to invite it, or sign in with the username they gave you.',
    )
  }
}

export default NoAccountError
