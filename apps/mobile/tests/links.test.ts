import { describe, expect, it } from 'vitest'

import { linkTargetOf, slipOfScanned } from '../src/links.ts'

const SLIP = '#o=greenfield&u=ali&p=jalwa-e2e-password'
const ROOM = '01a22e50-dadb-7f14-8fb5-9f411ff44401'
const MESSAGE = '01a22e50-d881-7cdf-a416-7b7ed8bc3cd4'
const slip = { organisation: 'greenfield', username: 'ali', password: 'jalwa-e2e-password' }

describe('linkTargetOf', () => {
  it('should fill the sign-in form from a slip on the app’s scheme or the service’s own address', () => {
    expect(linkTargetOf(`jalwa://add-account${SLIP}`, 'jalwa://')).toEqual({ slip })
    expect(linkTargetOf(`https://jalwa.chat/add-account${SLIP}`, 'https://jalwa.chat')).toEqual({ slip })
  })

  it('should not take a slip from any other address', () => {
    expect(linkTargetOf(`https://evil.test/add-account${SLIP}`, 'https://jalwa.chat')).toEqual({
      path: `https://evil.test/add-account${SLIP}`,
    })
  })

  it('should open a message’s room at it, and an invite at the start', () => {
    expect(linkTargetOf(`jalwa://message/${ROOM}/${MESSAGE}`)).toEqual({
      path: `/room/${ROOM}?messageId=${MESSAGE}`,
    })
    expect(linkTargetOf('jalwa://invite')).toEqual({ path: '/' })
    expect(linkTargetOf('https://jalwa.chat/invite')).toEqual({ path: '/' })
  })

  it('should offer a test update link’s channel', () => {
    expect(linkTargetOf('https://jalwa.chat/test-update/feature-x')).toEqual({ path: '/test-update?channel=feature-x' })
    expect(linkTargetOf('jalwa://test-update/feature-x')).toEqual({ path: '/test-update?channel=feature-x' })
  })

  it('should leave the app’s own routes alone, even one ending in invite', () => {
    expect(linkTargetOf('/manage/invite')).toEqual({ path: '/manage/invite' })
    expect(linkTargetOf('jalwa://manage/invite')).toEqual({ path: 'jalwa://manage/invite' })
  })
})

describe('slipOfScanned', () => {
  it('should read a slip from a trusted QR, and nothing from another', () => {
    expect(slipOfScanned(`jalwa://add-account${SLIP}`, 'jalwa://')).toEqual(slip)
    expect(slipOfScanned(`https://evil.test/add-account${SLIP}`, 'https://jalwa.chat')).toBeNull()
    expect(slipOfScanned('https://example.com')).toBeNull()
  })
})
