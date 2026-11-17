import AppError from './AppError.ts'

class MessageDeletedError extends AppError {
  constructor() {
    super('message_deleted', 'This message was deleted.')
  }
}

export default MessageDeletedError
