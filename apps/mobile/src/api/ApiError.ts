// A refused request, with the backend's code and its sentence for people. Status 0 means the backend could not be reached
class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly retryAfterSeconds: number | null = null,
  ) {
    super(message)
  }
}

export default ApiError
