import { beforeEach, describe, expect, it, vi } from 'vitest'

const updates = vi.hoisted(() => ({
  isEnabled: true,
  channel: 'production',
  setUpdateRequestHeadersOverride: vi.fn(),
  checkForUpdateAsync: vi.fn(),
  fetchUpdateAsync: vi.fn(),
}))
const restart = vi.hoisted(() => ({
  canRestartNow: vi.fn(() => true),
  restartToUpdate: vi.fn(() => Promise.resolve(true)),
}))

vi.mock('expo-updates', () => updates)
vi.mock('expo-secure-store', () => ({ setItem: vi.fn(), getItem: vi.fn(), deleteItemAsync: vi.fn() }))
vi.mock('expo-constants', () => ({
  default: { expoConfig: { updates: { requestHeaders: { 'expo-channel-name': 'production' } } } },
}))
vi.mock('../src/updates/restartToUpdate.ts', () => ({
  default: restart.restartToUpdate,
  canRestartNow: restart.canRestartNow,
}))

const { leaveTestChannel, switchToTestChannel, testChannelOf } = await import('../src/updates/updateChannel.ts')

const TEST_HEADERS = { 'expo-channel-name': 'feature-x' }

describe('switchToTestChannel', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    updates.channel = 'production'
    restart.canRestartNow.mockReturnValue(true)
  })

  it('should ask the channel, download its update and restart on it', async () => {
    updates.checkForUpdateAsync.mockResolvedValue({ isAvailable: true })

    expect(await switchToTestChannel('feature-x')).toBe('switched')
    expect(updates.setUpdateRequestHeadersOverride.mock.calls).toEqual([[TEST_HEADERS]])
    expect(updates.fetchUpdateAsync).toHaveBeenCalled()
    expect(restart.restartToUpdate).toHaveBeenCalled()
  })

  it('should go back to the build’s own channel when the test channel has nothing', async () => {
    updates.checkForUpdateAsync.mockResolvedValue({ isAvailable: false, isRollBackToEmbedded: true })

    expect(await switchToTestChannel('feature-x')).toBe('nothing-there')
    expect(updates.setUpdateRequestHeadersOverride.mock.calls).toEqual([[TEST_HEADERS], [null]])
    expect(restart.restartToUpdate).not.toHaveBeenCalled()
  })

  it('should go back to the test channel it was on when another fails', async () => {
    updates.channel = 'feature-a'
    updates.checkForUpdateAsync.mockRejectedValue(new Error('offline'))
    vi.spyOn(console, 'error').mockImplementation(() => undefined)

    expect(await switchToTestChannel('feature-b')).toBe('failed')
    expect(updates.setUpdateRequestHeadersOverride.mock.calls).toEqual([
      [{ 'expo-channel-name': 'feature-b' }],
      [{ 'expo-channel-name': 'feature-a' }],
    ])
  })

  it('should change nothing while a voice note is being recorded', async () => {
    restart.canRestartNow.mockReturnValue(false)

    expect(await switchToTestChannel('feature-x')).toBe('busy')
    expect(updates.setUpdateRequestHeadersOverride).not.toHaveBeenCalled()
  })
})

describe('leaveTestChannel', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    restart.canRestartNow.mockReturnValue(true)
  })

  it('should clear the override and restart even when offline', async () => {
    updates.checkForUpdateAsync.mockRejectedValue(new Error('offline'))
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)

    await leaveTestChannel()

    expect(updates.setUpdateRequestHeadersOverride.mock.calls).toEqual([[null]])
    expect(restart.restartToUpdate).toHaveBeenCalled()
  })
})

describe('testChannelOf', () => {
  it('should name only a channel other than the build’s own', () => {
    expect(testChannelOf('production')).toBeNull()
    expect(testChannelOf('feature-x')).toBe('feature-x')
    expect(testChannelOf(null)).toBeNull()
  })
})
