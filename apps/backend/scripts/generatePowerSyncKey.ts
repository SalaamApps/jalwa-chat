import { exportJWK, generateKeyPair } from 'jose'

// Prints a new Ed25519 private key as a JWK, for POWERSYNC_PRIVATE_KEY. Run once per deployment and keep it secret.
const { privateKey } = await generateKeyPair('EdDSA', { crv: 'Ed25519', extractable: true })
const jwk = await exportJWK(privateKey)

console.log(JSON.stringify({ ...jwk, kid: `jalwa-${new Date().toISOString().slice(0, 10)}`, alg: 'EdDSA' }))
