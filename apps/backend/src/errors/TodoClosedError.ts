import AppError from './AppError.ts'

class TodoClosedError extends AppError {
  constructor() {
    super('todo_closed', 'This task is closed.')
  }
}

export default TodoClosedError
