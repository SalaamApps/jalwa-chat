import { describe, expect, it, vi } from 'vitest'

vi.mock('expo-secure-store', () => ({}))

const { withRecent } = await import('../src/search/useRecentSearches.ts')

describe('withRecent', () => {
  it('should put a search first, once whatever its case, keep the newest eight, and skip an empty one', () => {
    expect(withRecent(['volcano', 'trip'], 'Trip ')).toEqual(['Trip', 'volcano'])
    expect(withRecent(['volcano'], '  ')).toEqual(['volcano'])
    expect(
      withRecent(
        Array.from({ length: 8 }, (_, index) => `s${index}`),
        'new',
      ),
    ).toEqual(['new', 's0', 's1', 's2', 's3', 's4', 's5', 's6'])
  })
})
