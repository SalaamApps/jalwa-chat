import ApiError from './ApiError.ts'

type ErrorBody = { error?: { code?: string; message?: string } }

/**
 * The ApiError for a refused response: the backend's code and message when its body has them, and how long to wait
 * when it says too many requests.
 */
const toApiError = (status: number, body: unknown, retryAfter: string | null): ApiError => {
  const error = (body as ErrorBody | null)?.error
  const seconds = Number(retryAfter)

  return new ApiError(
    status,
    error?.code ?? 'request_failed',
    error?.message ?? `Something went wrong (${status}). Try again.`,
    retryAfter && Number.isFinite(seconds) && seconds > 0 ? Math.ceil(seconds) : null,
  )
}

export default toApiError
