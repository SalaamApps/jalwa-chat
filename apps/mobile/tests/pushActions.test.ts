import type { NotificationResponse } from 'expo-notifications'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  dismissNotificationAsync: vi.fn(() => Promise.resolve()),
  scheduleNotificationAsync: vi.fn(() => Promise.resolve('')),
  request: vi.fn(() => Promise.resolve(null)),
  markPushRead: vi.fn(() => Promise.resolve()),
  lockedUserIds: [] as string[],
  seenSafety: null as string | null,
}))

vi.mock('expo-notifications', () => ({
  dismissNotificationAsync: mocks.dismissNotificationAsync,
  scheduleNotificationAsync: mocks.scheduleNotificationAsync,
}))
vi.mock('expo-secure-store', () => ({ getItemAsync: () => Promise.resolve(mocks.seenSafety) }))
vi.mock('../src/api/request.ts', () => ({ default: mocks.request }))
vi.mock('../src/notifications/pushReceipts.ts', () => ({ markPushRead: mocks.markPushRead }))
vi.mock('../src/notifications/pushState.ts', () => ({
  readPushState: () => ({ lockedUserIds: mocks.lockedUserIds }),
}))
const accounts = vi.hoisted(() => ({ list: [{ userId: 'mo', token: 'token' }] }))
vi.mock('../src/auth/sessionStorage.ts', () => ({
  readAccounts: () => Promise.resolve({ accounts: accounts.list }),
}))

const { answerPushAction, categoryOf, DONE_ACTION, REPLY_ACTION, SNOOZE_ACTION } =
  await import('../src/notifications/pushActions.ts')

const IDENTIFIER = 'room-mo-football'

// As Android's background task gets a button pressed with the app closed: the data as JSON
const answerOf = (actionIdentifier: string, messageId: string, userText?: string) =>
  ({
    actionIdentifier,
    userText,
    notification: {
      date: 0,
      request: {
        identifier: IDENTIFIER,
        trigger: { channelId: 'messages' },
        content: {
          dataString: JSON.stringify({ userId: 'mo', roomId: 'football', messageId, kind: 'reminder', receipt: 'r' }),
        },
      },
    },
  }) as unknown as NotificationResponse

const replyOf = (messageId: string, userText: string) => answerOf(REPLY_ACTION, messageId, userText)

describe('answerPushAction', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.lockedUserIds = []
    mocks.seenSafety = null
    accounts.list = [{ userId: 'mo', token: 'token' }]
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
  })

  it('should send a reply pressed with the app closed, and take the notification away', async () => {
    await answerPushAction(replyOf('m1', ' On my way '))

    expect(mocks.request).toHaveBeenCalledWith(
      '/rooms/football/messages',
      expect.objectContaining({ body: expect.objectContaining({ content: 'On my way' }) as unknown, token: 'token' }),
    )
    expect(mocks.dismissNotificationAsync).toHaveBeenCalledWith(IDENTIFIER)
    expect(mocks.markPushRead).toHaveBeenCalled()
  })

  // Android keeps the reply spinning until the app changes its notification
  it('should take the notification away when the reply can’t be sent, and say so', async () => {
    mocks.request.mockRejectedValueOnce(new Error('offline'))

    await answerPushAction(replyOf('m2', 'On my way'))

    expect(mocks.dismissNotificationAsync).toHaveBeenCalledWith(IDENTIFIER)
    expect(mocks.scheduleNotificationAsync).toHaveBeenCalledWith(
      expect.objectContaining({ content: expect.objectContaining({ title: 'Your reply wasn’t sent' }) as unknown }),
    )
    expect(mocks.markPushRead).not.toHaveBeenCalled()
  })

  it('should take the notification away for a locked account, without sending', async () => {
    mocks.lockedUserIds = ['mo']

    await answerPushAction(replyOf('m3', 'On my way'))

    expect(mocks.dismissNotificationAsync).toHaveBeenCalledWith(IDENTIFIER)
    expect(mocks.request).not.toHaveBeenCalled()
  })

  it('should hold a managed account’s reply until it has seen the safety reminder', async () => {
    mocks.seenSafety = 'false'

    await answerPushAction(replyOf('m9', 'On my way'))

    expect(mocks.request).not.toHaveBeenCalled()
    expect(mocks.scheduleNotificationAsync).toHaveBeenCalledWith(
      expect.objectContaining({ content: expect.objectContaining({ body: 'Open Jalwa to reply.' }) as unknown }),
    )
  })

  it('should say a reply from an account signed out since wasn’t sent', async () => {
    accounts.list = []

    await answerPushAction(replyOf('m4', 'On my way'))

    expect(mocks.request).not.toHaveBeenCalled()
    expect(mocks.scheduleNotificationAsync).toHaveBeenCalledWith(
      expect.objectContaining({
        content: expect.objectContaining({ body: 'Open Jalwa and sign in to reply.' }) as unknown,
      }),
    )
  })

  it('should snooze a reminder 5 minutes, without marking the room read', async () => {
    const before = Date.now()

    await answerPushAction(answerOf(SNOOZE_ACTION, 'm5'))

    const [path, options] = mocks.request.mock.calls[0] as unknown as [string, { body: { remindAt: string } }]
    expect(path).toBe('/messages/m5/saved')
    expect(new Date(options.body.remindAt).getTime() - before).toBeGreaterThanOrEqual(5 * 60 * 1000)
    expect(mocks.dismissNotificationAsync).toHaveBeenCalledWith(IDENTIFIER)
    expect(mocks.markPushRead).not.toHaveBeenCalled()
  })

  it('should snooze a reminder again when it comes back', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      await answerPushAction(answerOf(SNOOZE_ACTION, 'm8'))
      await answerPushAction(answerOf(SNOOZE_ACTION, 'm8'))
      vi.advanceTimersByTime(5 * 60 * 1000)
      await answerPushAction(answerOf(SNOOZE_ACTION, 'm8'))
    } finally {
      vi.useRealTimers()
    }

    // The second, heard by both the listener and Android's background task, is the same press
    expect(mocks.request).toHaveBeenCalledTimes(2)
  })

  it('should mark a reminder done', async () => {
    await answerPushAction(answerOf(DONE_ACTION, 'm6'))

    expect(mocks.request).toHaveBeenCalledWith(
      '/messages/m6/saved',
      expect.objectContaining({ method: 'PUT', body: { completedAt: expect.any(String) as string } }),
    )
  })

  it('should say a snooze that can’t reach Jalwa didn’t happen', async () => {
    mocks.request.mockRejectedValueOnce(new Error('offline'))

    await answerPushAction(answerOf(SNOOZE_ACTION, 'm7'))

    expect(mocks.scheduleNotificationAsync).toHaveBeenCalledWith(
      expect.objectContaining({
        content: expect.objectContaining({ title: 'The reminder wasn’t snoozed' }) as unknown,
      }),
    )
  })
})

describe('categoryOf', () => {
  it('should offer Snooze and Mark as done only on a reminder the person set', () => {
    const push = { userId: 'mo', roomId: 'football', messageId: 'm1' }

    expect(categoryOf({ ...push, kind: 'reminder', receipt: 'r' })).toBe('reminder')
    expect(categoryOf({ ...push, kind: 'important', receipt: 'r' })).toBe('message')
    expect(categoryOf(push)).toBe('message')
  })
})
