import { describe, expect, it } from 'vitest'

import toApiError from '../src/api/toApiError.ts'

describe('toApiError', () => {
  it("should keep the backend's code and message", () => {
    const error = toApiError(
      400,
      { error: { code: 'invalid_sign_in_code', message: 'That code is wrong or has expired. Ask for a new one.' } },
      null,
    )

    expect(error.status).toBe(400)
    expect(error.code).toBe('invalid_sign_in_code')
    expect(error.message).toBe('That code is wrong or has expired. Ask for a new one.')
    expect(error.retryAfterSeconds).toBeNull()
  })

  it('should read how long to wait from Retry-After', () => {
    const error = toApiError(429, { error: { code: 'too_many_requests', message: 'Try again later.' } }, '42')

    expect(error.retryAfterSeconds).toBe(42)
  })

  it('should ignore a Retry-After that is not a number of seconds', () => {
    expect(toApiError(429, null, 'Wed, 21 Oct 2026 07:28:00 GMT').retryAfterSeconds).toBeNull()
    expect(toApiError(429, null, '0').retryAfterSeconds).toBeNull()
  })

  it('should give a sentence when the body has no error, such as from a proxy', () => {
    const error = toApiError(502, null, null)

    expect(error.code).toBe('request_failed')
    expect(error.message).toBe('Something went wrong (502). Try again.')
  })
})
