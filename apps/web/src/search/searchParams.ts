import type { SearchDate, SearchFilters } from '@jalwa/client/searchFilters'
import type { SearchKind } from '@jalwa/client/searchItemsOf'
import { z } from 'zod'

// A search's words, kind and filters, kept in the address so it can be bookmarked, sent or gone back to
export const SearchParamsSchema = z.object({
  q: z.string().optional(),
  kind: z.enum(['rooms', 'people', 'tasks', 'messages', 'files']).optional(),
  from: z.string().optional(),
  room: z.string().optional(),
  has: z.enum(['photos', 'files', 'voice', 'links', 'polls']).optional(),
  // Today and the rest, or a month such as 2026-11, as SearchDate has them
  date: z
    .string()
    .regex(/^(today|yesterday|last7|last30|\d{4}-\d{1,2})$/)
    .transform((date) => date as SearchDate)
    .optional(),
  label: z.string().optional(),
  only: z.enum(['mentions', 'saved']).optional(),
})

export type SearchParams = z.infer<typeof SearchParamsSchema>

// The filters a search's address holds
export const filtersOf = (params: SearchParams): SearchFilters => ({
  authorUserId: params.from ?? null,
  roomId: params.room ?? null,
  has: params.has ?? null,
  date: params.date ?? null,
  roomLabelId: params.label ?? null,
  only: params.only ?? null,
})

// The address for a search, leaving out what isn't set, so it stays short
export const paramsOf = (words: string, filters: SearchFilters, kind: SearchKind | 'all'): SearchParams => ({
  q: words.trim() ? words : undefined,
  kind: kind === 'all' ? undefined : kind,
  from: filters.authorUserId ?? undefined,
  room: filters.roomId ?? undefined,
  has: filters.has ?? undefined,
  date: filters.date ?? undefined,
  label: filters.roomLabelId ?? undefined,
  only: filters.only ?? undefined,
})
