import AppError from './AppError.ts'

// The session has a passcode, and the request came without a proof of a recent unlock
class SessionLockedError extends AppError {
  override readonly status = 423

  constructor() {
    super('session_locked', 'Unlock Jalwa with your passcode.')
  }
}

export default SessionLockedError
