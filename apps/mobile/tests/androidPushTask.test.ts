import { beforeEach, describe, expect, it, vi } from 'vitest'

import { showDataPush } from '../src/notifications/androidPushTask.ts'
import type { PushText } from '../src/notifications/pushReceipts.ts'

const phone = vi.hoisted(() => ({
  shown: [] as string[],
  scheduled: new Map<string, string>(),
  lockedUserIds: [] as string[],
  answers: new Map<string, (text: PushText | null) => void>(),
}))

vi.mock('react-native', () => ({ Platform: { OS: 'android' } }))
vi.mock('expo-task-manager', () => ({ defineTask: vi.fn() }))
vi.mock('expo-notifications', () => ({
  SchedulableTriggerInputTypes: { TIME_INTERVAL: 'timeInterval' },
  scheduleNotificationAsync: ({
    identifier,
    content,
    trigger,
  }: {
    identifier: string
    content: { body: string }
    trigger: { seconds?: number }
  }) => {
    if (trigger.seconds) phone.scheduled.set(identifier, content.body)
    else phone.shown.push(content.body)
    return Promise.resolve(identifier)
  },
  cancelScheduledNotificationAsync: (identifier: string) => {
    phone.scheduled.delete(identifier)
    return Promise.resolve()
  },
}))
vi.mock('../src/sync/syncForPush.ts', () => ({ default: () => Promise.resolve() }))
vi.mock('../src/notifications/pushActions.ts', () => ({ answerPushAction: vi.fn(), categoryOf: () => 'message' }))
vi.mock('../src/notifications/pushState.ts', () => ({
  addUnreadRoom: vi.fn(),
  readPushState: () => ({ unreadRoomIds: {}, lockedUserIds: phone.lockedUserIds }),
}))
vi.mock('../src/notifications/pushReceipts.ts', () => ({
  fetchPushText: ({ messageId, userId }: { messageId: string; userId: string }) =>
    new Promise((resolve) => {
      phone.answers.set(userId === 'mo' ? messageId : `${userId}:${messageId}`, resolve)
    }),
}))

const push = (messageId: string, roomId: string, userId = 'mo') => ({
  userId,
  roomId,
  messageId,
  kind: 'message',
  receipt: 'signed',
})

const answer = async (messageId: string, text: PushText | null) => {
  await vi.waitFor(() => {
    expect(phone.answers.has(messageId)).toBe(true)
  })
  phone.answers.get(messageId)?.(text)
}

describe('showDataPush', () => {
  beforeEach(() => {
    phone.shown.length = 0
    phone.scheduled.clear()
    phone.lockedUserIds = []
  })

  it('should leave a notification without the text to Android until the text comes, and show a push once', async () => {
    const showing = showDataPush(push('m1', 'football'))
    await showDataPush(push('m1', 'football'))
    await vi.waitFor(() => {
      expect([...phone.scheduled]).toEqual([['room-mo-football', 'New message']])
    })

    await answer('m1', { title: 'Football club', body: 'Tara: Hi' })
    await showing

    expect(phone.shown).toEqual(['Tara: Hi'])
    expect(phone.scheduled.size).toBe(0)
  })

  it('should show a room’s latest message when an earlier one’s text arrives last', async () => {
    const first = showDataPush(push('m2', 'science'))
    const second = showDataPush(push('m3', 'science'))

    await answer('m3', { title: '7B Science', body: 'Tara: Second' })
    await second
    await answer('m2', { title: '7B Science', body: 'Tara: First' })
    await first

    expect(phone.shown).toEqual(['Tara: Second'])
  })

  it('should show a message to each account on the phone that is in its room', async () => {
    const parent = showDataPush(push('m6', 'trips'))
    const child = showDataPush(push('m6', 'trips', 'adam'))
    await vi.waitFor(() => {
      expect([...phone.scheduled.keys()]).toEqual(['room-mo-trips', 'room-adam-trips'])
    })

    await answer('m6', { title: 'Trips', body: 'Tara: For Mo' })
    await answer('adam:m6', { title: 'Trips', body: 'Tara: For Adam' })
    await Promise.all([parent, child])

    expect(phone.shown.toSorted()).toEqual(['Tara: For Adam', 'Tara: For Mo'])
  })

  it('should show no text for a locked account, or when there is none', async () => {
    phone.lockedUserIds = ['mo']
    const locked = showDataPush(push('m4', 'music'))
    await answer('m4', { title: 'Music', body: 'Tara: Secret' })
    await locked

    phone.lockedUserIds = []
    const deleted = showDataPush(push('m5', 'music'))
    await answer('m5', null)
    await deleted

    expect(phone.shown).toEqual(['New message', 'New message'])
  })
})
