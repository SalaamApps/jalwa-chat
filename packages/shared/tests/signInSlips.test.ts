import { describe, expect, it } from 'vitest'

import { qrModulesOf, slipLinkOf, slipOfLink } from '../src/signInSlips.ts'

const slip = { organisation: 'greenfield', username: 'ali.khan', password: 'kq7m-x3dr-ph' }

describe('slipLinkOf and slipOfLink', () => {
  it('should put the slip after the # of the app’s link, and read it back', () => {
    const link = slipLinkOf(slip)

    expect(link).toBe('jalwa://add-account#o=greenfield&u=ali.khan&p=kq7m-x3dr-ph')
    expect(slipOfLink(link)).toEqual(slip)
  })

  it('should make a universal link from the service’s address, with or without its slash', () => {
    expect(slipLinkOf(slip, 'https://jalwa.chat')).toBe(slipLinkOf(slip, 'https://jalwa.chat/'))
    expect(slipOfLink(slipLinkOf(slip, 'https://jalwa.chat'))).toEqual(slip)
  })

  it('should keep a password that needs escaping', () => {
    const odd = { ...slip, password: 'a&b=c#d e+f' }

    expect(slipOfLink(slipLinkOf(odd))).toEqual(odd)
  })

  it('should find no slip in other links or one missing a detail', () => {
    expect(slipOfLink('jalwa://add-account')).toBeNull()
    expect(slipOfLink('jalwa://rooms#o=greenfield&u=ali&p=x')).toBeNull()
    expect(slipOfLink('https://evil.test/xadd-account#o=greenfield&u=ali&p=x')).toBeNull()
    expect(slipOfLink('jalwa://add-account#o=greenfield&u=ali')).toBeNull()
    expect(slipOfLink('jalwa://add-account#o=greenfield&u=ali&p=%E0%A4%A')).toBeNull()
  })
})

describe('qrModulesOf', () => {
  it('should give a square of squares, with the three finder squares in their corners', () => {
    const modules = qrModulesOf(slipLinkOf(slip))
    const size = modules.length

    expect(modules.every((row) => row.length === size)).toBe(true)
    // Each finder square's top-left corner is dark
    expect([modules[0]?.[0], modules[0]?.[size - 7], modules[size - 7]?.[0]]).toEqual([true, true, true])
  })
})
