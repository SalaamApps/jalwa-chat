import AppError from './AppError.ts'

class PollClosedError extends AppError {
  override readonly status = 409

  constructor() {
    super('poll_closed', 'This poll is closed.')
  }
}

export default PollClosedError
