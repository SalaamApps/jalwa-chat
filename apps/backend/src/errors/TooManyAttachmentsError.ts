import AppError from './AppError.ts'

class TooManyAttachmentsError extends AppError {
  override readonly status = 422

  constructor() {
    super('too_many_attachments', 'A message can have up to 10 files.')
  }
}

export default TooManyAttachmentsError
