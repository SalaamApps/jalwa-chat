// Limits the backend enforces. Limits the app also needs live in @jalwa/shared/limits.

export const SIGN_IN_CODE_LENGTH = 6
export const SIGN_IN_CODE_LIFETIME_MS = 10 * 60 * 1000 // 10 mins
export const SIGN_IN_CODE_MAX_FAILED_ATTEMPTS = 5

export const SIGN_IN_CODE_REQUESTS_PER_EMAIL = { limit: 5, windowMs: 15 * 60 * 1000 } // 5 every 15 mins
export const SIGN_IN_CODE_REQUESTS_PER_IP = { limit: 20, windowMs: 15 * 60 * 1000 } // 20 every 15 mins
export const SIGN_IN_ATTEMPTS_PER_IP = { limit: 30, windowMs: 15 * 60 * 1000 } // 30 every 15 mins
