import { SIGN_IN_CODE_LIFETIME_MS } from '@jalwa/shared/limits'
import { describe, expect, it } from 'vitest'

import isPendingSignInLive from '../src/auth/isPendingSignInLive.ts'

describe('isPendingSignInLive', () => {
  const sentAt = Date.UTC(2026, 10, 24, 9, 0)

  it('should go back to the code step while the code still works', () => {
    expect(isPendingSignInLive({ email: 'member@jalwa.test', sentAt }, sentAt + SIGN_IN_CODE_LIFETIME_MS - 1)).toBe(
      true,
    )
  })

  it('should start again once the code has expired', () => {
    expect(isPendingSignInLive({ email: 'member@jalwa.test', sentAt }, sentAt + SIGN_IN_CODE_LIFETIME_MS)).toBe(false)
  })

  it('should start again when no code was sent', () => {
    expect(isPendingSignInLive(null, sentAt)).toBe(false)
  })
})
