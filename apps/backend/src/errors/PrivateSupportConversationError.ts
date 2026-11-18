import AppError from './AppError.ts'

class PrivateSupportConversationError extends AppError {
  override readonly status = 409

  constructor() {
    super(
      'support_conversation_private',
      'A support conversation is only for the person who opened it and the admins, so nobody else can be added.',
    )
  }
}

export default PrivateSupportConversationError
