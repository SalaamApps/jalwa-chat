import { createHash } from 'node:crypto'

// Session tokens and sign-in codes are stored only as hashes, so a copy of the database cannot be used to sign in
const hashSecret = (secret: string): string => createHash('sha256').update(secret).digest('hex')

export default hashSecret
