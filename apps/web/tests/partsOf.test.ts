import { BULK_CHANGE_PEOPLE_MAX } from '@jalwa/shared/limits'
import { describe, expect, it } from 'vitest'

import partsOf from '../src/manage/partsOf.ts'

const idsOf = (count: number) => Array.from({ length: count }, (_, index) => `user-${index}`)

describe('partsOf', () => {
  it('should send a choice that fits in one request as one part', () => {
    expect(partsOf(idsOf(3))).toEqual([idsOf(3)])
    expect(partsOf(idsOf(BULK_CHANGE_PEOPLE_MAX))).toHaveLength(1)
  })

  it('should split a larger choice into full parts and the rest, keeping everyone once, in order', () => {
    const ids = idsOf(BULK_CHANGE_PEOPLE_MAX * 2 + 1)
    const parts = partsOf(ids)

    expect(parts.map((part) => part.length)).toEqual([BULK_CHANGE_PEOPLE_MAX, BULK_CHANGE_PEOPLE_MAX, 1])
    expect(parts.flat()).toEqual(ids)
  })

  it('should make no parts for nobody', () => {
    expect(partsOf([])).toEqual([])
  })
})
