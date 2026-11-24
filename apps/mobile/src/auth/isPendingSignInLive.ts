import { SIGN_IN_CODE_LIFETIME_MS } from '@jalwa/shared/limits'

import type { PendingSignIn } from './sessionStorage.ts'

// Whether the code sent for this sign-in can still work, so reopening the app goes back to the code step
const isPendingSignInLive = (pending: PendingSignIn | null, now: number): pending is PendingSignIn =>
  pending !== null && now - pending.sentAt < SIGN_IN_CODE_LIFETIME_MS

export default isPendingSignInLive
