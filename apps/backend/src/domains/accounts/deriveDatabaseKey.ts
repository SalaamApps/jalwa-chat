import { hkdfSync } from 'node:crypto'

const DATABASE_KEY_BYTES = 32

/**
 * The key a web session's database in the browser is encrypted with, derived from SECRET_KEY and the session, so
 * nothing new is stored, and handed out only to an unlocked session. A new SECRET_KEY means every browser syncs again.
 */
const deriveDatabaseKey = (secretKey: string, sessionId: string): string =>
  Buffer.from(hkdfSync('sha256', secretKey, sessionId, 'jalwa web database', DATABASE_KEY_BYTES)).toString('hex')

export default deriveDatabaseKey
