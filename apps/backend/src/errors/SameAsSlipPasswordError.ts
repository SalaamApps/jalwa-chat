import AppError from './AppError.ts'

class SameAsSlipPasswordError extends AppError {
  override readonly status = 422

  constructor() {
    super('same_as_slip_password', 'Choose a password different from the one on your sign-in slip.')
  }
}

export default SameAsSlipPasswordError
