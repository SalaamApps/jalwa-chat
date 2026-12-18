import { DeviceProblemKind } from '@jalwa/shared/devices'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// The native modules, faked: one file's text and the keychain in a map
const fake = vi.hoisted(() => ({ text: null as string | null, keychain: new Map<string, string>() }))

vi.mock('expo-secure-store', () => ({
  getItem: (key: string) => fake.keychain.get(key) ?? null,
  setItem: (key: string, value: string) => fake.keychain.set(key, value),
  deleteItemAsync: (key: string) => {
    fake.keychain.delete(key)
    return Promise.resolve()
  },
}))

vi.mock('expo-constants', () => ({ default: { expoConfig: { version: '1.4.0' } } }))

vi.mock('expo-file-system', () => ({
  Paths: { document: '/documents' },
  File: class {
    get exists() {
      return fake.text !== null
    }
    textSync() {
      return fake.text ?? ''
    }
    write(text: string) {
      fake.text = text
      return Promise.resolve()
    }
  },
}))

type Sent = { userId: string; kinds: string[] }

const load = async () => {
  vi.resetModules()
  return import('../src/problems/problemReports.ts')
}

describe('problemReports', () => {
  beforeEach(() => {
    fake.text = null
    fake.keychain.clear()
  })

  it('should send an account its own problems and the app’s, and keep the app’s for an account that failed', async () => {
    const { reportProblem, sendProblems } = await load()
    reportProblem(DeviceProblemKind.sync, new Error('Unauthorized'), { userId: 'jane' })
    reportProblem(DeviceProblemKind.pushToken, new Error('No APNs'))
    const sent: Sent[] = []

    const record = (userId: string, problems: { kind: string }[]) => {
      sent.push({ userId, kinds: problems.map((problem) => problem.kind) })
      return Promise.resolve(true)
    }

    await sendProblems(['jane', 'sam'], (userId, problems) =>
      userId === 'sam' ? Promise.reject(new Error('Offline')) : record(userId, problems),
    )
    await sendProblems(['jane', 'sam'], record)
    await sendProblems(['jane', 'sam'], record)

    expect(sent).toEqual([
      { userId: 'jane', kinds: [DeviceProblemKind.sync, DeviceProblemKind.pushToken] },
      { userId: 'sam', kinds: [DeviceProblemKind.pushToken] },
    ])
  })

  it('should leave out the same problem again within the hour', async () => {
    const { reportProblem, sendProblems } = await load()
    reportProblem(DeviceProblemKind.sync, new Error('Unauthorized'), { userId: 'jane' })
    reportProblem(DeviceProblemKind.sync, new Error('Unauthorized'), { userId: 'jane' })
    reportProblem(DeviceProblemKind.sync, new Error('Forbidden'), { userId: 'jane' })
    const messages: string[] = []

    await sendProblems(['jane'], (_, problems) => {
      messages.push(...problems.map((problem) => problem.message))
      return Promise.resolve(true)
    })

    expect(messages).toEqual(['Error: Unauthorized', 'Error: Forbidden'])
  })

  it('should send the error the app went down with on the next launch', async () => {
    const previous = vi.fn()
    const handlers: ((error: unknown, isFatal?: boolean) => void)[] = []
    vi.stubGlobal('ErrorUtils', {
      getGlobalHandler: () => previous,
      setGlobalHandler: (handler: (error: unknown, isFatal?: boolean) => void) => handlers.push(handler),
    })
    const crashing = await load()
    crashing.catchCrashes()
    handlers[0]?.(new TypeError('boom'), true)
    expect(previous).toHaveBeenCalled()

    const relaunched = await load()
    const sent: string[] = []
    await relaunched.sendProblems(['jane'], (_, problems) => {
      sent.push(...problems.map((problem) => `${problem.kind} ${problem.message} ${problem.appVersion}`))
      return Promise.resolve(true)
    })

    expect(sent).toEqual(['crash TypeError: boom 1.4.0'])
    expect(fake.keychain.size).toBe(0)
    vi.unstubAllGlobals()
  })

  it('should keep problems for an account with no device row yet, and send none when no account is here', async () => {
    const { reportProblem, sendProblems } = await load()
    reportProblem(DeviceProblemKind.sync, new Error('Unauthorized'), { userId: 'jane' })
    reportProblem(DeviceProblemKind.pushToken, new Error('No APNs'))
    const sent: string[] = []

    await sendProblems([], () => Promise.resolve(true))
    await sendProblems(['jane'], () => Promise.resolve(false))
    await sendProblems(['jane'], (_, problems) => {
      sent.push(...problems.map((problem) => problem.kind))
      return Promise.resolve(true)
    })

    expect(sent).toEqual([DeviceProblemKind.sync, DeviceProblemKind.pushToken])
  })

  it('should leave addresses, quoted text, ids and long numbers out of what an admin reads', async () => {
    const { reportProblem, sendProblems } = await load()
    reportProblem(
      DeviceProblemKind.sync,
      new SyntaxError(
        'Unexpected token in "Salaam all" from https://api.jalwa.test/x?token=abc at 0193f2a4-7c1e-7000-8000-123456789abc, 1234567',
      ),
      { userId: 'jane' },
    )
    reportProblem(DeviceProblemKind.pushToken, '')
    const messages: string[] = []

    await sendProblems(['jane'], (_, problems) => {
      messages.push(...problems.map((problem) => problem.message))
      return Promise.resolve(true)
    })

    expect(messages).toEqual([
      'SyntaxError: Unexpected token in "…" from <address> at <id>, <number>',
      DeviceProblemKind.pushToken,
    ])
  })
})
