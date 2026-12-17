import { describe, expect, it } from 'vitest'

import pollVoteRemindersOf from '../../../../src/domains/polls/pollVoteRemindersOf.ts'

// Such as 18T13:05, a day in December and a time
const at = (dayAndTime: string) => new Date(`2026-12-${dayAndTime}:00Z`)

describe('pollVoteRemindersOf', () => {
  it('should remind a day and 2 hours before a poll closes', () => {
    const poll = { createdAt: at('15T09:00'), closesAt: at('18T17:00') }

    expect(pollVoteRemindersOf({ ...poll, now: at('16T09:00') })).toEqual({ isDue: false, nextAt: at('17T17:00') })
    expect(pollVoteRemindersOf({ ...poll, now: at('17T17:00') })).toEqual({ isDue: true, nextAt: at('18T15:00') })
    expect(pollVoteRemindersOf({ ...poll, now: at('18T15:10') })).toEqual({ isDue: true, nextAt: null })
    expect(pollVoteRemindersOf({ ...poll, now: at('18T15:20') })).toEqual({ isDue: false, nextAt: null })
  })

  it('should leave out a reminder from before the poll was sent', () => {
    const poll = { createdAt: at('18T09:00'), closesAt: at('18T17:00') }

    expect(pollVoteRemindersOf({ ...poll, now: at('18T09:00') })).toEqual({ isDue: false, nextAt: at('18T15:00') })
  })

  it('should remind once, a day after it was sent, when a poll has no closing time', () => {
    const poll = { createdAt: at('18T09:00'), closesAt: null }

    expect(pollVoteRemindersOf({ ...poll, now: at('18T09:00') })).toEqual({ isDue: false, nextAt: at('19T09:00') })
    expect(pollVoteRemindersOf({ ...poll, now: at('19T09:00') })).toEqual({ isDue: true, nextAt: null })
  })
})
