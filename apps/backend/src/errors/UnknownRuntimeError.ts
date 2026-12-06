import AppError from './AppError.ts'

class UnknownRuntimeError extends AppError {
  override readonly status = 409

  constructor() {
    super(
      'unknown_runtime',
      'No build of the app is out with this runtime version. Publish with --allow-new-runtime once one is.',
    )
  }
}

export default UnknownRuntimeError
