import ApiError from './ApiError.ts'
import toApiError from './toApiError.ts'

// Set in apps/mobile/.env. On the Android emulator, `adb reverse tcp:3000 tcp:3000` makes localhost reach the Mac
export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:3000'

// A request that hangs on a weak connection gives up after this, so a button never spins for minutes
const REQUEST_TIMEOUT_MS = 20 * 1000 // 20 seconds

type RequestOptions = {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  body?: unknown
  token?: string | null
}

/**
 * Calls the backend, signed in with the given session token. Resolves to the parsed JSON, or null for an empty
 * response. Throws an ApiError with the backend's code and message when it refuses, or with status 0 and the code
 * `unreachable` when it can't be reached, times out or the connection drops mid-answer.
 */
const request = async <Result = unknown>(
  path: string,
  { method = 'GET', body, token }: RequestOptions = {},
): Promise<Result> => {
  const controller = new AbortController()
  const timeout = setTimeout(() => {
    controller.abort()
  }, REQUEST_TIMEOUT_MS)

  let response: Response
  let parsed: unknown
  try {
    response = await fetch(`${API_URL}${path}`, {
      method,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    })
    const text = await response.text()
    const isJson = response.headers.get('Content-Type')?.includes('application/json') ?? false
    parsed = text && isJson ? JSON.parse(text) : null
  } catch {
    throw new ApiError(0, 'unreachable', "Can't reach Jalwa. Check your connection and try again.")
  } finally {
    clearTimeout(timeout)
  }

  if (!response.ok) throw toApiError(response.status, parsed, response.headers.get('Retry-After'))

  return parsed as Result
}

export default request
