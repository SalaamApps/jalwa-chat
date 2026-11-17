import AppError from './AppError.ts'

class InviteUnavailableError extends AppError {
  constructor() {
    super('invite_unavailable', 'This invite has expired or was withdrawn. Ask an admin for a new one.')
  }
}

export default InviteUnavailableError
