import AppError from './AppError.ts'

class ForwardNotAllowedError extends AppError {
  override readonly status = 403

  constructor() {
    super('forward_not_allowed', 'This message cannot be forwarded there.')
  }
}

export default ForwardNotAllowedError
