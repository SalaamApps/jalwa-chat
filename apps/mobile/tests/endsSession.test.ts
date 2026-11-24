import { describe, expect, it } from 'vitest'

import ApiError from '../src/api/ApiError.ts'
import endsSession from '../src/auth/endsSession.ts'

describe('endsSession', () => {
  it('should sign out when the backend says the session has ended', () => {
    expect(endsSession(new ApiError(401, 'unauthenticated', 'You are not signed in.'))).toBe(true)
  })

  it('should stay signed in when the backend cannot be reached', () => {
    expect(endsSession(new ApiError(0, 'unreachable', "Can't reach Jalwa."))).toBe(false)
  })

  it('should stay signed in on a server or proxy error', () => {
    expect(endsSession(new ApiError(500, 'internal_error', 'Something went wrong.'))).toBe(false)
    expect(endsSession(new ApiError(502, 'request_failed', 'Something went wrong (502). Try again.'))).toBe(false)
  })

  it('should stay signed in on another 401, such as a wrong password', () => {
    expect(
      endsSession(new ApiError(401, 'invalid_credentials', 'The organisation, username or password is wrong.')),
    ).toBe(false)
  })

  it('should stay signed in on an error that is not from the backend', () => {
    expect(endsSession(new TypeError('Network request failed'))).toBe(false)
  })
})
