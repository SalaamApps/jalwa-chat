import type { NotificationResponse } from 'expo-notifications'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  dismissNotificationAsync: vi.fn(() => Promise.resolve()),
  scheduleNotificationAsync: vi.fn(() => Promise.resolve('')),
  request: vi.fn(() => Promise.resolve(null)),
  markPushRead: vi.fn(() => Promise.resolve()),
  lockedUserIds: [] as string[],
}))

vi.mock('expo-notifications', () => ({
  dismissNotificationAsync: mocks.dismissNotificationAsync,
  scheduleNotificationAsync: mocks.scheduleNotificationAsync,
}))
vi.mock('../src/api/request.ts', () => ({ default: mocks.request }))
vi.mock('../src/notifications/pushReceipts.ts', () => ({ markPushRead: mocks.markPushRead }))
vi.mock('../src/notifications/pushState.ts', () => ({
  readPushState: () => ({ lockedUserIds: mocks.lockedUserIds }),
}))
const accounts = vi.hoisted(() => ({ list: [{ userId: 'mo', token: 'token' }] }))
vi.mock('../src/auth/sessionStorage.ts', () => ({
  readAccounts: () => Promise.resolve({ accounts: accounts.list }),
}))

const { answerPushAction, REPLY_ACTION } = await import('../src/notifications/pushActions.ts')

const IDENTIFIER = 'room-mo-football'

// As Android's background task gets a Reply pressed with the app closed: the data as JSON
const replyOf = (messageId: string, userText: string) =>
  ({
    actionIdentifier: REPLY_ACTION,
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

describe('answerPushAction', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.lockedUserIds = []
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
})
