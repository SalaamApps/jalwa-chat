import { NO_FILTERS } from '@jalwa/client/searchFilters'
import { describe, expect, it } from 'vitest'

import { filtersOf, paramsOf, SearchParamsSchema } from '../src/search/searchParams.ts'

describe('search params', () => {
  it('should keep a search in the address and read it back the same', () => {
    const filters = { ...NO_FILTERS, authorUserId: 'u1', has: 'photos' as const, date: '2026-11' as const }
    const params = paramsOf('trip forms', filters, 'messages')

    expect(params).toEqual({ q: 'trip forms', kind: 'messages', from: 'u1', has: 'photos', date: '2026-11' })
    expect(filtersOf(SearchParamsSchema.parse(params))).toEqual(filters)
  })

  it('should leave out what isn’t set, so the address stays short', () => {
    expect(JSON.parse(JSON.stringify(paramsOf('   ', NO_FILTERS, 'all')))).toEqual({})
  })

  it('should refuse a date it can’t read, as one typed into the address could be', () => {
    expect(SearchParamsSchema.safeParse({ date: 'last7' }).success).toBe(true)
    expect(SearchParamsSchema.safeParse({ date: 'next week' }).success).toBe(false)
    expect(SearchParamsSchema.safeParse({ kind: 'everything' }).success).toBe(false)
  })
})
