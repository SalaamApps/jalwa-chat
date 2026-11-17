import { createHash } from 'node:crypto'

// Session tokens are stored only as hashes. A token has 256 random bits, so a plain hash cannot be reversed.
const hashSecret = (secret: string): string => createHash('sha256').update(secret).digest('hex')

export default hashSecret
