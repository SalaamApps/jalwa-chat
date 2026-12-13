import ApiError from './ApiError.ts'
import { readCredentials } from '../auth/accountStorage.ts'
import { API_URL } from '../settings.ts'

type RequestOptions = {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  body?: unknown
  // In place of the open account's, such as for an account just signed in
  token?: string
}

type ErrorBody = { error?: { code?: string; message?: string } }

// Told to the session, which shows the lock screen, or forgets the account whose session ended
export const SESSION_LOCKED_EVENT = 'jalwa:session-locked'
export const SESSION_ENDED_EVENT = 'jalwa:session-ended'

// What a refused request was sent with, as the open account, or its unlock, may have changed while it ran
export type RefusedWith = { token: string; unlockProof: string | null }

// What a request signs in with, for the few that can't go through request(), such as an upload with progress
export const authHeadersOf = (token?: string): Record<string, string> => {
  const credentials = readCredentials()
  const signedInWith = token ?? credentials?.token
  if (!signedInWith) return {}
  const unlockProof = token ? null : credentials?.unlockProof
  return { Authorization: `Bearer ${signedInWith}`, ...(unlockProof ? { 'X-Unlock-Proof': unlockProof } : {}) }
}

/**
 * Calls the backend at its own address, signed in as the open account. Resolves to the parsed JSON, or null for an
 * empty response, and throws an ApiError with the backend's message when it refuses.
 */
const request = async <Result = unknown>(
  path: string,
  { method = 'GET', body, token }: RequestOptions = {},
): Promise<Result> => {
  const headers = authHeadersOf(token)
  const response = await fetch(`${API_URL}${path}`, {
    method,
    headers: { ...headers, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  })

  const text = await response.text()
  const isJson = response.headers.get('Content-Type')?.includes('application/json') ?? false
  const parsed: unknown = text && isJson ? JSON.parse(text) : text || null

  if (!response.ok) {
    const error = (parsed as ErrorBody | null)?.error
    // Only the open account's session, not one being signed in with
    const sentToken = headers.Authorization?.slice('Bearer '.length)
    if (!token && sentToken && (response.status === 423 || response.status === 401)) {
      const type = response.status === 423 ? SESSION_LOCKED_EVENT : SESSION_ENDED_EVENT
      const detail: RefusedWith = { token: sentToken, unlockProof: headers['X-Unlock-Proof'] ?? null }
      window.dispatchEvent(new CustomEvent(type, { detail }))
    }
    throw new ApiError(
      response.status,
      error?.code ?? 'request_failed',
      error?.message ?? `Request failed (${response.status}).`,
    )
  }

  return parsed as Result
}

export default request
