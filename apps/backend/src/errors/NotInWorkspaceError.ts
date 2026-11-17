import AppError from './AppError.ts'

class NotInWorkspaceError extends AppError {
  constructor() {
    super('not_in_workspace', 'Someone you chose is not in this workspace.')
  }
}

export default NotInWorkspaceError
