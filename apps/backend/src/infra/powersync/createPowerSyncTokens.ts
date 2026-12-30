import { importJWK, type JWK, SignJWT } from 'jose'

// Keep in sync with SYNC_TOKEN_REUSE_MS in @jalwa/client's createConnector, which must stay well under it
export const POWERSYNC_TOKEN_LIFETIME_SECONDS = 5 * 60 // 5 mins

type CreatePowerSyncTokens = {
  privateKey: string
  audience: string
}

/**
 * Signs the short-lived tokens a device gives PowerSync, and gives the public key for PowerSync to check them. A token
 * lasts five minutes, so signing out everywhere takes effect within minutes. Removing someone from a room takes effect
 * at once whatever the token, since access is in the rows the streams read.
 */
const createPowerSyncTokens = ({ privateKey, audience }: CreatePowerSyncTokens) => {
  const privateJwk = JSON.parse(privateKey) as JWK
  const { kid } = privateJwk
  if (!kid) throw new Error('POWERSYNC_PRIVATE_KEY needs a kid')
  if (privateJwk.kty !== 'OKP' || privateJwk.crv !== 'Ed25519' || !privateJwk.d || !privateJwk.x) {
    throw new Error('POWERSYNC_PRIVATE_KEY must be an Ed25519 private JWK')
  }

  // An Ed25519 JWK's public half is the same key without `d`
  const publicJwk = { kty: 'OKP', crv: 'Ed25519', x: privateJwk.x, kid, alg: 'EdDSA', use: 'sig' }

  // Imported on first use, so the factory stays synchronous
  let signingKey: ReturnType<typeof importJWK> | null = null

  // Forgotten if it fails, so one failed import does not fail every later token
  const importSigningKey = async () => {
    try {
      return await importJWK(privateJwk, 'EdDSA')
    } catch (error) {
      signingKey = null
      throw error
    }
  }

  const signToken = async (userId: string) => {
    signingKey ??= importSigningKey()

    const issuedAt = Math.floor(Date.now() / 1000)
    const expiresAt = issuedAt + POWERSYNC_TOKEN_LIFETIME_SECONDS

    const token = await new SignJWT({})
      .setProtectedHeader({ alg: 'EdDSA', kid })
      .setSubject(userId)
      .setAudience(audience)
      .setIssuedAt(issuedAt)
      .setExpirationTime(expiresAt)
      .sign(await signingKey)

    return { token, expiresAt: new Date(expiresAt * 1000) }
  }

  return { signToken, jwks: { keys: [publicJwk] } }
}

export type PowerSyncTokens = ReturnType<typeof createPowerSyncTokens>

export default createPowerSyncTokens
