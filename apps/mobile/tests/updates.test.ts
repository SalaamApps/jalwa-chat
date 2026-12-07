// Types only, as the package's code needs React Native
import type { UpdateInfo } from 'expo-updates'
import { describe, expect, it, vi } from 'vitest'

import aboutThisVersion from '../src/updates/aboutThisVersion.ts'
import updateStatusOf from '../src/updates/updateStatusOf.ts'
import waitForStartupUpdate from '../src/updates/waitForStartupUpdate.ts'

const updateWith = (metadata: Record<string, string>) =>
  ({
    type: 'new',
    updateId: 'a1b2c3d4-0000-0000-0000-000000000000',
    createdAt: new Date('2026-12-06T12:00:00Z'),
    manifest: { metadata },
  }) as unknown as UpdateInfo

describe('updateStatusOf', () => {
  it('should be none until an update has downloaded', () => {
    expect(updateStatusOf({ isUpdatePending: false, downloadedUpdate: updateWith({}) })).toBe('none')
    expect(updateStatusOf({ isUpdatePending: true })).toBe('none')
  })

  it('should be ready for an ordinary update and urgent for one marked so', () => {
    expect(updateStatusOf({ isUpdatePending: true, downloadedUpdate: updateWith({}) })).toBe('ready')
    expect(updateStatusOf({ isUpdatePending: true, downloadedUpdate: updateWith({ urgent: 'true' }) })).toBe('urgent')
  })

  it('should be urgent for a rollback, which takes back an update that went wrong', () => {
    const rollback = {
      type: 'rollback',
      updateId: undefined,
      createdAt: new Date(),
      manifest: undefined,
    } as unknown as UpdateInfo

    expect(updateStatusOf({ isUpdatePending: true, downloadedUpdate: rollback })).toBe('urgent')
  })
})

describe('aboutThisVersion', () => {
  const running = { version: '1.2.0', isEnabled: true, isEmbeddedLaunch: false, updateId: null, testChannel: null }

  it('should give only the version where updates are off', () => {
    expect(aboutThisVersion({ ...running, isEnabled: false })).toBe('Jalwa 1.2.0')
  })

  it('should give only the version on the code the app was installed with', () => {
    expect(aboutThisVersion({ ...running, isEmbeddedLaunch: true, updateId: 'EMBEDDED' })).toBe('Jalwa 1.2.0')
  })

  it('should add the end of the update id, in lower case as the server has it', () => {
    const text = aboutThisVersion({ ...running, updateId: 'A1B2C3D4-0000-0000-0000-00000003F9A2C' })

    expect(text).toBe('Jalwa 1.2.0 (3f9a2c)')
  })

  it('should name the test channel the update came from', () => {
    const text = aboutThisVersion({ ...running, updateId: '00000003F9A2C', testChannel: 'feature-x' })

    expect(text).toBe('Jalwa 1.2.0 (3f9a2c, feature-x)')
  })
})

describe('waitForStartupUpdate', () => {
  const BUDGET_MS = 10_000

  it('should be true once a new update has downloaded', async () => {
    const updates = {
      checkForUpdateAsync: () => Promise.resolve({ isAvailable: true }),
      fetchUpdateAsync: () => Promise.resolve({ isNew: true }),
    }

    expect(await waitForStartupUpdate(updates, BUDGET_MS)).toBe(true)
  })

  it('should be false when there is nothing new, so the app opens', async () => {
    const fetchUpdateAsync = vi.fn(() => Promise.resolve({ isNew: true }))
    const updates = { checkForUpdateAsync: () => Promise.resolve({ isAvailable: false }), fetchUpdateAsync }

    expect(await waitForStartupUpdate(updates, BUDGET_MS)).toBe(false)
    expect(fetchUpdateAsync).not.toHaveBeenCalled()
  })

  it('should be false when the server can not be reached, so nobody is stuck on the splash screen', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const updates = {
      checkForUpdateAsync: () => Promise.reject(new Error('offline')),
      fetchUpdateAsync: () => Promise.resolve({ isNew: true }),
    }

    expect(await waitForStartupUpdate(updates, BUDGET_MS)).toBe(false)
  })

  it('should give up when a download takes longer than the budget', async () => {
    vi.useFakeTimers()
    const updates = {
      checkForUpdateAsync: () => Promise.resolve({ isAvailable: true }),
      // A slow connection, never finishing
      fetchUpdateAsync: () => new Promise<{ isNew: boolean }>(() => undefined),
    }

    const waiting = waitForStartupUpdate(updates, BUDGET_MS)
    await vi.advanceTimersByTimeAsync(BUDGET_MS)

    expect(await waiting).toBe(false)
    vi.useRealTimers()
  })
})
