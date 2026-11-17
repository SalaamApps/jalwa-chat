import AppError from './AppError.ts'

class InvalidEmojiError extends AppError {
  constructor() {
    super('invalid_emoji', 'A reaction is one emoji.')
  }
}

export default InvalidEmojiError
