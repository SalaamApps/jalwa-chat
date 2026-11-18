import AppError from './AppError.ts'

// The app writes in a schema this backend does not know yet, as when an app update ships before the backend's
class AppNewerThanServerError extends AppError {
  override readonly status = 503

  constructor() {
    super('app_newer_than_server', 'The server is being updated. Your changes will be sent when it is ready.')
  }
}

export default AppNewerThanServerError
