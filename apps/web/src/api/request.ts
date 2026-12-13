import ApiError from './ApiError.ts'
import { readToken } from '../auth/tokenStorage.ts'
import { API_URL } from '../settings.ts'

type RequestOptions = {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  body?: unknown
}

type ErrorBody = { error?: { code?: string; message?: string } }

/**
 * Calls the backend at its own address, signed in with the stored session token. Resolves to the parsed
 * JSON, or null for an empty response, and throws an ApiError with the backend's message when it refuses.
 */
const request = async <Result = unknown>(
  path: string,
  { method = 'GET', body }: RequestOptions = {},
): Promise<Result> => {
  const token = readToken()
  const response = await fetch(`${API_URL}${path}`, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })

  const text = await response.text()
  const isJson = response.headers.get('Content-Type')?.includes('application/json') ?? false
  const parsed: unknown = text && isJson ? JSON.parse(text) : text || null

  if (!response.ok) {
    const error = (parsed as ErrorBody | null)?.error
    throw new ApiError(
      response.status,
      error?.code ?? 'request_failed',
      error?.message ?? `Request failed (${response.status}).`,
    )
  }

  return parsed as Result
}

export default request
