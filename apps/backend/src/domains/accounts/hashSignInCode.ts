import { createHmac } from 'node:crypto'

/**
 * A six-digit code has a million values, so a plain hash of one is reversed in moments. An HMAC keyed by the server's
 * secret cannot be, without the secret.
 */
const hashSignInCode = (secretKey: string, email: string, code: string): string =>
  createHmac('sha256', secretKey).update(`${email}:${code}`).digest('hex')

export default hashSignInCode
