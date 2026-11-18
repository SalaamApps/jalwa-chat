// A fixed Ed25519 key for tests only. Never use it anywhere else.
export const TEST_POWERSYNC_PRIVATE_KEY = JSON.stringify({
  kty: 'OKP',
  crv: 'Ed25519',
  x: '6u3iVLS__RfeDP3Cy1c0Ld_ySIqe69oZheR_sbqGnB4',
  d: 'TJhqsLvgOTT9rm0pm1mjWjzz91OXYO-2ER5lS2wWjKU',
  kid: 'jalwa-test',
  alg: 'EdDSA',
})
