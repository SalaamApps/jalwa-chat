import AppError from './AppError.ts'

class InvalidIdError extends AppError {
  constructor() {
    super('invalid_id', 'This row has the wrong id for what it is about.')
  }
}

export default InvalidIdError
