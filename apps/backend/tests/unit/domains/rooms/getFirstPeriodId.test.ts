import { describe, expect, it } from 'vitest'

import getFirstPeriodId from '../../../../src/domains/rooms/getFirstPeriodId.ts'

const START_SEQ_BY_PERIOD_ID = new Map([
  ['first', 10],
  ['second', 20],
])

describe('getFirstPeriodId', () => {
  it('should read the room in full when any source gives it in full', () => {
    expect(getFirstPeriodId([{ from_period_id: 'second' }, { from_period_id: null }], START_SEQ_BY_PERIOD_ID)).toBe(
      null,
    )
  })

  it('should read from the earliest period any source gives', () => {
    expect(getFirstPeriodId([{ from_period_id: 'second' }, { from_period_id: 'first' }], START_SEQ_BY_PERIOD_ID)).toBe(
      'first',
    )
  })

  it('should read in full with no sources, since there is nothing to narrow it', () => {
    expect(getFirstPeriodId([], START_SEQ_BY_PERIOD_ID)).toBe(null)
  })
})
