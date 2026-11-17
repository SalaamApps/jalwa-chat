import AppError from './AppError.ts'

class PollClosedError extends AppError {
  constructor() {
    super('poll_closed', 'This poll is closed.')
  }
}

export default PollClosedError
