import AppError from './AppError.ts'

class ForwardMismatchError extends AppError {
  constructor() {
    super('forward_mismatch', 'A forwarded message has to say exactly what the original said.')
  }
}

export default ForwardMismatchError
