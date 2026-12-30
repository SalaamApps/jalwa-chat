import { beforeEach, describe, expect, it, vi } from 'vitest'

import syncForPush from '../src/sync/syncForPush.ts'

// What the phone holds and does: which account the screens sync, the databases a push opened, and the messages each
// push is waiting on, which the test brings or lets run out
const phone = vi.hoisted(() => ({
  screenUserId: null as string | null,
  restarts: [] as string[],
  connects: [] as string[],
  closed: [] as string[],
  deleted: [] as string[],
  catchingUp: false,
  accounts: [{ userId: 'mo', token: 'mo-session' }],
  waits: new Map<string, (arrived: boolean) => void>(),
}))

vi.mock('react-native', () => ({ Platform: { OS: 'android' } }))
vi.mock('../src/api/request.ts', () => ({ default: vi.fn() }))
vi.mock('../src/auth/sessionStorage.ts', () => ({
  readAccounts: () => Promise.resolve({ accounts: phone.accounts, activeUserId: null }),
}))
vi.mock('../src/sync/screenSync.ts', () => ({
  isScreenSync: (userId: string) => phone.screenUserId === userId,
  isScreenSyncCatchingUp: () => phone.catchingUp,
  restartScreenSync: (userId: string) => phone.restarts.push(userId),
}))
vi.mock('../src/sync/accountDatabases.ts', () => ({
  openAccountDatabase: (userId: string) =>
    Promise.resolve({
      connect: () => {
        phone.connects.push(userId)
        return Promise.resolve()
      },
    }),
  closeAccountDatabase: (userId: string) => {
    phone.closed.push(userId)
    return Promise.resolve()
  },
  deleteAccountDatabase: (userId: string) => {
    phone.deleted.push(userId)
    return Promise.resolve()
  },
}))
vi.mock('../src/sync/waitForMessage.ts', () => ({
  default: (_db: unknown, messageId: string) =>
    new Promise<boolean>((resolve) => {
      phone.waits.set(messageId, resolve)
    }),
}))

const push = (messageId: string, userId = 'mo') => ({ userId, roomId: 'science', messageId })

// Settles the wait for a message once syncForPush has started it
const settle = async (messageId: string, arrived: boolean) => {
  await vi.waitFor(() => {
    expect(phone.waits.has(messageId)).toBe(true)
  })
  phone.waits.get(messageId)?.(arrived)
  phone.waits.delete(messageId)
}

describe('syncForPush', () => {
  beforeEach(() => {
    phone.screenUserId = null
    phone.restarts.length = 0
    phone.connects.length = 0
    phone.closed.length = 0
    phone.deleted.length = 0
    phone.catchingUp = false
    phone.accounts = [{ userId: 'mo', token: 'mo-session' }]
    phone.waits.clear()
  })

  it('should restart the screens’ stream when it doesn’t bring the message in time, as one that died silently', async () => {
    phone.screenUserId = 'mo'

    const syncing = syncForPush(push('m1'))
    await settle('m1', false)
    await syncing

    expect(phone.restarts).toEqual(['mo'])
  })

  it('should leave a stream still catching up alone, as after another push restarted it in a busy room', async () => {
    phone.screenUserId = 'mo'
    phone.catchingUp = true

    const syncing = syncForPush(push('m1'))
    await settle('m1', false)
    await syncing

    expect(phone.restarts).toEqual([])
  })

  it('should leave the screens’ stream alone when the message arrives', async () => {
    phone.screenUserId = 'mo'

    const syncing = syncForPush(push('m1'))
    await settle('m1', true)
    await syncing

    expect(phone.restarts).toEqual([])
    expect(phone.connects).toEqual([])
  })

  it('should sync an account no screen shows until the message arrives, then close it, as with the app closed', async () => {
    const syncing = syncForPush(push('m1'))
    await settle('m1', true)
    await syncing

    expect(phone.connects).toEqual(['mo'])
    expect(phone.closed).toEqual(['mo'])
  })

  it('should delete the database rather than close it when the account was signed out meanwhile', async () => {
    const syncing = syncForPush(push('m1'))
    await vi.waitFor(() => {
      expect(phone.waits.has('m1')).toBe(true)
    })
    phone.accounts = []
    await settle('m1', false)
    await syncing

    expect(phone.deleted).toEqual(['mo'])
    expect(phone.closed).toEqual([])
  })

  it('should keep the database open when the screens took it over meanwhile, as on opening the notification', async () => {
    const syncing = syncForPush(push('m1'))
    await vi.waitFor(() => {
      expect(phone.waits.has('m1')).toBe(true)
    })
    phone.screenUserId = 'mo'
    await settle('m1', true)
    await syncing

    expect(phone.closed).toEqual([])
  })

  it('should connect once for two pushes to the same closed account, and close after the last', async () => {
    const first = syncForPush(push('m1'))
    const second = syncForPush(push('m2'))
    await settle('m1', true)
    await first

    expect(phone.closed).toEqual([])

    await settle('m2', true)
    await second

    expect(phone.connects).toEqual(['mo'])
    expect(phone.closed).toEqual(['mo'])
  })

  it('should handle a push once when both the background task and the open app get it', async () => {
    phone.screenUserId = 'mo'

    const fromTask = syncForPush(push('m1'))
    const fromListener = syncForPush(push('m1'))
    await settle('m1', false)
    await Promise.all([fromTask, fromListener])

    expect(phone.restarts).toEqual(['mo'])
  })

  it('should do nothing for an account no longer on the phone', async () => {
    await syncForPush(push('m1', 'signed-out'))

    expect(phone.connects).toEqual([])
  })
})
