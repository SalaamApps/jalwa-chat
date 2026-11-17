import AppError from './AppError.ts'

class InvalidLinkError extends AppError {
  constructor() {
    super(
      'invalid_link',
      'An account can be linked to one main account, and a main account cannot itself be linked to another.',
    )
  }
}

export default InvalidLinkError
