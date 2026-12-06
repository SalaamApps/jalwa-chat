import AppError from './AppError.ts'

class UnknownRuntimeError extends AppError {
  override readonly status = 409

  constructor() {
    super(
      'unknown_runtime',
      'No installed build of the app has this runtime version, so no phone would get the update.',
    )
  }
}

export default UnknownRuntimeError
