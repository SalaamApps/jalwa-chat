// Types only, as the package's code needs React Native
import type { UpdateInfo } from 'expo-updates'
import { describe, expect, it } from 'vitest'

import aboutThisVersion from '../src/updates/aboutThisVersion.ts'
import updateStatusOf from '../src/updates/updateStatusOf.ts'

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
  const running = { version: '1.2.0', isEnabled: true, isEmbeddedLaunch: false, updateId: null, createdAt: null }

  it('should give only the version where updates are off', () => {
    expect(aboutThisVersion({ ...running, isEnabled: false })).toBe('Jalwa 1.2.0')
  })

  it('should say when the app runs the code it was installed with', () => {
    expect(aboutThisVersion({ ...running, isEmbeddedLaunch: true, updateId: 'EMBEDDED' })).toBe(
      'Jalwa 1.2.0\nNo update installed yet',
    )
  })

  it('should name the update and its day, in lower case as the server does', () => {
    const text = aboutThisVersion({
      ...running,
      updateId: 'A1B2C3D4-0000-0000-0000-000000000000',
      createdAt: new Date('2026-12-06T12:00:00Z'),
    })

    expect(text).toBe('Jalwa 1.2.0\nUpdate a1b2c3d4 of 6 Dec 2026')
  })
})
