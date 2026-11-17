import AppError from './AppError.ts'

class InvalidPollError extends AppError {
  constructor() {
    super('invalid_poll', 'A poll needs a question and between 2 and 10 different options.')
  }
}

export default InvalidPollError
