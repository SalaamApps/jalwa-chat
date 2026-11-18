import AppError from './AppError.ts'

class NotFoundError extends AppError {
  override readonly status = 404

  constructor(thing: string) {
    super('not_found', `The ${thing} does not exist.`)
  }
}

export default NotFoundError
