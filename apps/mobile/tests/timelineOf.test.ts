import { describe, expect, it } from 'vitest'

import timelineOf from '../src/room/timelineOf.ts'

const ME = 'me'
const NOW = new Date(2026, 10, 25, 12, 0)

const message = (id: string, seq: number | null, author: string, at: Date) => ({
  id,
  seq,
  author_user_id: author,
  created_at: seq === null ? null : at.toISOString(),
  client_created_at: at.toISOString(),
})

const summaryOf = (items: ReturnType<typeof timelineOf>) =>
  items.map((item) => {
    if (item.type === 'day') return `day ${item.label}`
    if (item.type === 'message') {
      return `${item.key}${item.isFirstInRun ? ' first' : ''}${item.isLastInRun ? ' last' : ''}`
    }
    return item.type === 'event' ? `event ${item.key}` : 'unread'
  })

describe('timelineOf', () => {
  it('should put days, events, the new messages line and runs by author in seq order', () => {
    const messages = [
      message('a1', 1, 'ali', new Date(2026, 10, 24, 9, 0)),
      message('a2', 2, 'ali', new Date(2026, 10, 24, 9, 0, 30)),
      message('a3', 4, 'ali', new Date(2026, 10, 25, 9, 0)),
      message('m1', 5, ME, new Date(2026, 10, 25, 9, 1)),
      message('s1', 6, 'sam', new Date(2026, 10, 25, 9, 2)),
      message('s2', 7, 'sam', new Date(2026, 10, 25, 9, 10)),
      message('sending', null, ME, new Date(2026, 10, 25, 11, 0)),
    ]
    const events = [{ id: 'joined', seq: 3, created_at: new Date(2026, 10, 24, 10, 0).toISOString() }]

    expect(summaryOf(timelineOf(messages, events, { userId: ME, readSeq: 5, now: NOW }))).toEqual([
      'day Yesterday',
      'a1 first',
      'a2 last',
      'event joined',
      'day Today',
      'a3 first last',
      'm1 first last',
      'unread',
      's1 first last',
      's2 first last',
      'sending first last',
    ])
  })

  it('should leave out the new messages line when nothing is unread, or the room was never read', () => {
    const messages = [message('a1', 1, 'ali', new Date(2026, 10, 25, 9, 0))]

    expect(summaryOf(timelineOf(messages, [], { userId: ME, readSeq: 1, now: NOW }))).not.toContain('unread')
    expect(summaryOf(timelineOf(messages, [], { userId: ME, readSeq: 0, now: NOW }))).not.toContain('unread')
  })

  it("should keep each row's key unique when a wrong clock brings a day back", () => {
    const messages = [
      message('a1', 1, 'ali', new Date(2026, 10, 25, 9, 0)),
      message('a2', 2, 'ali', new Date(2026, 10, 24, 9, 0)),
      message('a3', 3, 'ali', new Date(2026, 10, 25, 9, 5)),
    ]
    const keys = timelineOf(messages, [], { userId: ME, readSeq: 3, now: NOW }).map((item) => item.key)

    expect(new Set(keys).size).toBe(keys.length)
  })
})
