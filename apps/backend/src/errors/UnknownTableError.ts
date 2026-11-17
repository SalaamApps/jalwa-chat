import AppError from './AppError.ts'

class UnknownTableError extends AppError {
  constructor() {
    super('unknown_table', 'This app sent a change the server does not know.')
  }
}

export default UnknownTableError
