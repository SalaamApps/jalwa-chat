import AppError from './AppError.ts'

class InvalidCalendarEventError extends AppError {
  constructor() {
    super('invalid_event', 'An event needs a title, can’t end before it starts, and has each reminder once.')
  }
}

export default InvalidCalendarEventError
