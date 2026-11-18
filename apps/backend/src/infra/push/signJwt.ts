import { createPrivateKey, sign } from 'node:crypto'

type Algorithm = 'ES256' | 'RS256'

const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url')

/**
 * Signs a JSON web token with a PEM private key: ES256 for Apple's push key, RS256 for a Google service account.
 */
const signJwt = (
  { algorithm, keyId, claims }: { algorithm: Algorithm; keyId?: string; claims: Record<string, unknown> },
  privateKeyPem: string,
) => {
  const header = { alg: algorithm, typ: 'JWT', ...(keyId ? { kid: keyId } : {}) }
  const unsigned = `${encode(header)}.${encode(claims)}`
  const signature = sign('sha256', Buffer.from(unsigned), {
    key: createPrivateKey(privateKeyPem),
    // JWTs carry an ECDSA signature as the two numbers side by side, not DER
    ...(algorithm === 'ES256' ? { dsaEncoding: 'ieee-p1363' as const } : {}),
  })
  return `${unsigned}.${signature.toString('base64url')}`
}

export default signJwt
