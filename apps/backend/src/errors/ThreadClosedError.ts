import AppError from './AppError.ts'

class ThreadClosedError extends AppError {
  override readonly status = 409

  constructor() {
    super('thread_closed', 'This person is no longer in the room, so their thread is closed.')
  }
}

export default ThreadClosedError
