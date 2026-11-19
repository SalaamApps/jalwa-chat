// A refused request, with the backend's code and its sentence for people
class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message)
  }
}

export default ApiError
