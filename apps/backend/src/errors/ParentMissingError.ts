import AppError from './AppError.ts'

class ParentMissingError extends AppError {
  constructor() {
    super('parent_missing', 'The message this belongs to is not there any more, so this was not sent.')
  }
}

export default ParentMissingError
