import { NO_FILTERS, type SearchFilters } from '@jalwa/client/searchFilters'
import { describe, expect, it, vi } from 'vitest'

import type { RecentSearch } from '../src/search/useRecentSearches.ts'

vi.mock('expo-router', () => ({}))
vi.mock('expo-secure-store', () => ({}))

const { readRecents, recentOf, withRecent } = await import('../src/search/useRecentSearches.ts')

describe('recent searches', () => {
  const words = (text: string, filters: Partial<SearchFilters> = {}, workspaceId = 'north'): RecentSearch => ({
    type: 'words',
    workspaceId,
    words: text,
    filters: { ...NO_FILTERS, ...filters },
  })

  it('should put a search first, once whatever its case, keeping the newest five of each workspace', () => {
    expect(withRecent([words('volcano'), words('trip')], words('Trip'))).toEqual([words('Trip'), words('volcano')])
    expect(withRecent([words('trip')], words('trip', { has: 'photos' }))).toHaveLength(2)
    const kept = ['a', 'b', 'c', 'd', 'e'].map((text) => words(text))
    const elsewhere = words('south', {}, 'south')
    expect(withRecent([...kept, elsewhere], words('new'))).toEqual([words('new'), ...kept.slice(0, 4), elsewhere])
  })

  it('should remember a search by its words and filters, one person alone as them, and browsing as nothing', () => {
    const recent = (text: string, filters: Partial<SearchFilters>) =>
      recentOf({ workspaceId: 'north', words: text, filters: { ...NO_FILTERS, ...filters } })
    expect(recent(' trip ', { has: 'photos' })).toEqual(words('trip', { has: 'photos' }))
    expect(recent('', { authorUserId: 'sam' })).toEqual({ type: 'person', workspaceId: 'north', userId: 'sam' })
    expect(recent('', { authorUserId: 'sam', has: 'photos' })).toEqual(
      words('', { authorUserId: 'sam', has: 'photos' }),
    )
    expect(recent(' ', {})).toBeNull()
  })

  it('should read back what it kept, and leave out the plain words an earlier version kept', () => {
    expect(readRecents(JSON.stringify(['volcano', words('trip')]))).toEqual([words('trip')])
    expect(readRecents(null)).toEqual([])
  })
})
