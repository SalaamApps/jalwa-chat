import { scrypt, timingSafeEqual } from 'node:crypto'

const KEY_BYTES = 32
const MAX_MEMORY_BYTES = 64 * 1024 * 1024 // 64 MB

/**
 * Checks a password against a hash made by Maktab Chat, stored as `scrypt$N$r$p$salt$hash`. Accounts brought from it
 * keep that hash until they next sign in. Any hash it cannot read is a wrong password.
 */
const verifyScryptPassword = async (stored: string, password: string): Promise<boolean> => {
  const [scheme, cost, blockSize, parallelism, salt, hash] = stored.split('$')
  if (scheme !== 'scrypt' || !salt || !hash) return false

  const expected = Buffer.from(hash, 'base64')
  if (expected.length !== KEY_BYTES) return false

  try {
    const key = await new Promise<Buffer>((resolve, reject) => {
      const options = { N: Number(cost), r: Number(blockSize), p: Number(parallelism), maxmem: MAX_MEMORY_BYTES }
      // Maktab Chat normalised passwords before hashing them
      scrypt(password.normalize('NFKC'), Buffer.from(salt, 'base64'), KEY_BYTES, options, (error, derived) => {
        if (error) reject(error)
        else resolve(derived)
      })
    })
    return timingSafeEqual(key, expected)
  } catch {
    // Settings scrypt refuses, or that would need more memory than allowed
    return false
  }
}

export default verifyScryptPassword
