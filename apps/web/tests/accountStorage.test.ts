import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  ACCOUNTS_KEY,
  activeAccountOf,
  isAccountListUnreadable,
  readAccounts,
  readCredentials,
  writeAccounts,
  writeUnlockProof,
} from '../src/auth/accountStorage.ts'

// The browser's storage, as a plain map
const storageOf = () => {
  const items = new Map<string, string>()
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => items.set(key, value),
    removeItem: (key: string) => items.delete(key),
  }
}

const account = (userId: string) => ({
  userId,
  token: `token-${userId}`,
  databaseId: `db-${userId}`,
  summary: { name: userId, signsInWith: `${userId}@school.test`, isLinked: false },
  hasPasscode: false,
})

describe('accountStorage', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', storageOf())
    vi.stubGlobal('sessionStorage', storageOf())
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('should start with no accounts', () => {
    expect(readAccounts()).toEqual({ accounts: [], activeUserId: null })
    expect(readCredentials()).toBeNull()
  })

  it('should read back the accounts written, and the one open', () => {
    writeAccounts({ accounts: [account('sam'), account('ali')], activeUserId: 'ali' })

    expect(activeAccountOf(readAccounts())?.userId).toBe('ali')
    expect(readCredentials()).toEqual({ token: 'token-ali', unlockProof: null })
  })

  it('should send the open account’s unlock proof with its token, until it is cleared', () => {
    writeAccounts({ accounts: [account('sam')], activeUserId: 'sam' })
    writeUnlockProof('sam', 'proof')
    expect(readCredentials()).toEqual({ token: 'token-sam', unlockProof: 'proof' })

    writeUnlockProof('sam', null)
    expect(readCredentials()).toEqual({ token: 'token-sam', unlockProof: null })
  })

  // A browser that stopped halfway through writing leaves a list that can't be read
  it('should treat a broken list as none, and say it is broken', () => {
    localStorage.setItem(ACCOUNTS_KEY, '{"accounts":[{"userId')

    expect(readAccounts()).toEqual({ accounts: [], activeUserId: null })
    expect(isAccountListUnreadable()).toBe(true)
  })
})
