import ApiError from './ApiError.ts'
import toApiError from './toApiError.ts'

// Set in apps/mobile/.env. On the Android emulator, `adb reverse tcp:3000 tcp:3000` makes localhost reach the Mac
export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:3000'

type RequestOptions = {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  body?: unknown
  token?: string | null
}

/**
 * Calls the backend, signed in with the given session token. Resolves to the parsed JSON, or null for an empty
 * response. Throws an ApiError with the backend's code and message when it refuses, or with status 0 when it can't be
 * reached.
 */
const request = async <Result = unknown>(
  path: string,
  { method = 'GET', body, token }: RequestOptions = {},
): Promise<Result> => {
  let response: Response
  try {
    response = await fetch(`${API_URL}${path}`, {
      method,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new ApiError(0, 'unreachable', "Can't reach Jalwa. Check your connection and try again.")
  }

  const text = await response.text()
  const isJson = response.headers.get('Content-Type')?.includes('application/json') ?? false
  const parsed: unknown = text && isJson ? JSON.parse(text) : null

  if (!response.ok) throw toApiError(response.status, parsed, response.headers.get('Retry-After'))

  return parsed as Result
}

export default request
