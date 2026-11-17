import AppError from './AppError.ts'

class InvalidVoteError extends AppError {
  constructor() {
    super('invalid_vote', 'That is not a choice this poll offers.')
  }
}

export default InvalidVoteError
