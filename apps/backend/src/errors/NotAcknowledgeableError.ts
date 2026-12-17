import AppError from './AppError.ts'

class NotAcknowledgeableError extends AppError {
  constructor() {
    super('not_acknowledgeable', 'Only someone else’s important message can be acknowledged.')
  }
}

export default NotAcknowledgeableError
