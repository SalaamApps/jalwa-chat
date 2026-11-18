import AppError from './AppError.ts'

class TodoClosedError extends AppError {
  override readonly status = 409

  constructor() {
    super('todo_closed', 'This task is closed.')
  }
}

export default TodoClosedError
