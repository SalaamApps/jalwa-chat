import { generateKeyPairSync, verify } from 'node:crypto'

import { describe, expect, it } from 'vitest'

import signJwt from '../../../../src/infra/push/signJwt.ts'

const verifyJwt = (jwt: string, publicKey: string, ecdsa: boolean) => {
  const [header = '', claims = '', signature = ''] = jwt.split('.')
  return verify(
    'sha256',
    Buffer.from(`${header}.${claims}`),
    { key: publicKey, ...(ecdsa ? { dsaEncoding: 'ieee-p1363' as const } : {}) },
    Buffer.from(signature, 'base64url'),
  )
}

describe('signJwt', () => {
  it('should sign ES256 as Apple wants, with the key id, in the JWT signature form', () => {
    const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' })
    const pem = (key: typeof privateKey, type: 'pkcs8' | 'spki') => key.export({ type, format: 'pem' }).toString()

    const jwt = signJwt({ algorithm: 'ES256', keyId: 'KEY123', claims: { iss: 'TEAM' } }, pem(privateKey, 'pkcs8'))

    const [header = ''] = jwt.split('.')
    expect(JSON.parse(Buffer.from(header, 'base64url').toString())).toEqual({ alg: 'ES256', typ: 'JWT', kid: 'KEY123' })
    expect(Buffer.from(jwt.split('.')[2] ?? '', 'base64url')).toHaveLength(64)
    expect(verifyJwt(jwt, pem(publicKey, 'spki'), true)).toBe(true)
  })

  it('should sign RS256 as Google wants', () => {
    const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })

    const jwt = signJwt(
      { algorithm: 'RS256', claims: { iss: 'service@example.com' } },
      privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
    )

    expect(verifyJwt(jwt, publicKey.export({ type: 'spki', format: 'pem' }).toString(), false)).toBe(true)
  })
})
