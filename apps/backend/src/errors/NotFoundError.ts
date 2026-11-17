import AppError from './AppError.ts'

class NotFoundError extends AppError {
  constructor(thing: string) {
    super('not_found', `The ${thing} does not exist.`)
  }
}

export default NotFoundError
