import { randomInt } from 'node:crypto'

import { MANAGED_PASSWORD_LENGTH } from '../../limits.ts'

// Leaves out letters and digits that look alike on a printed slip: 0 and o, 1 and l and i
const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789'

/**
 * A password for a sign-in slip, such as `kq7m-x3dr-ph`. Ten characters from 31 give about 50 bits, and sign-ins are
 * rate limited, so it cannot be guessed online.
 */
const generateManagedPassword = (): string => {
  const characters = Array.from({ length: MANAGED_PASSWORD_LENGTH }, () => ALPHABET[randomInt(ALPHABET.length)])
  return characters.join('').replace(/(.{4})(?=.)/g, '$1-')
}

export default generateManagedPassword
