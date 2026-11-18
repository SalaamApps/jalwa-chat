import { describe, expect, it } from 'vitest'

import getMessagePeriodId from '../../../../src/domains/messages/getMessagePeriodId.ts'

const PERIODS = [
  { id: 'first', start_seq: 10, started_at: new Date('2026-11-01T09:00:00Z') },
  { id: 'second', start_seq: 20, started_at: new Date('2026-11-02T09:00:00Z') },
]

describe('getMessagePeriodId', () => {
  it('should put a message in the period current when it was written', () => {
    expect(getMessagePeriodId(PERIODS, new Date('2026-11-01T12:00:00Z'), null)).toBe('first')
    expect(getMessagePeriodId(PERIODS, new Date('2026-11-03T12:00:00Z'), null)).toBe('second')
  })

  it('should put a message written before the first period in none', () => {
    expect(getMessagePeriodId(PERIODS, new Date('2026-10-30T12:00:00Z'), null)).toBe(null)
  })

  it('should never put a message before its author first period', () => {
    expect(getMessagePeriodId(PERIODS, new Date('2026-10-30T12:00:00Z'), 'second')).toBe('second')
    expect(getMessagePeriodId(PERIODS, new Date('2026-11-01T12:00:00Z'), 'second')).toBe('second')
  })

  it('should keep a later period for an author who reads from an earlier one', () => {
    expect(getMessagePeriodId(PERIODS, new Date('2026-11-03T12:00:00Z'), 'first')).toBe('second')
  })
})
