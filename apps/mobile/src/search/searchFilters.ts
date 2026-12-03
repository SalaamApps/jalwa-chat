import type { SearchHas, SearchOnly } from '@jalwa/client/messageSearch'

import { withDay } from '../components/dateTime.ts'

// Today and the rest move on with the calendar, so a search kept for later means its own day. A month is 2026-11
export type SearchDate = 'today' | 'yesterday' | 'last7' | 'last30' | `${number}-${number}`

export type SearchFilters = {
  authorUserId: string | null
  roomId: string | null
  has: SearchHas | null
  date: SearchDate | null
  roomLabelId: string | null
  only: SearchOnly | null
}

// One filter that is on
export type SearchFilter = {
  [Key in keyof SearchFilters]: { key: Key; value: NonNullable<SearchFilters[Key]> }
}[keyof SearchFilters]

export const NO_FILTERS: SearchFilters = {
  authorUserId: null,
  roomId: null,
  has: null,
  date: null,
  roomLabelId: null,
  only: null,
}

export const HAS_LABELS: Record<SearchHas, string> = {
  photos: 'Photos',
  files: 'Files',
  voice: 'Voice notes',
  links: 'Links',
  polls: 'Polls',
}

export const ONLY_LABELS: Record<SearchOnly, string> = { mentions: 'Mentions you', saved: 'Saved' }

const DAYS_LABELS = { today: 'Today', yesterday: 'Yesterday', last7: 'Last 7 days', last30: 'Last 30 days' }
const MONTHS_OFFERED = 12

const isDays = (date: SearchDate): date is keyof typeof DAYS_LABELS => date in DAYS_LABELS

const monthOf = (date: SearchDate) => {
  const [year, month] = date.split('-').map(Number)
  return { year: year ?? 0, month: (month ?? 1) - 1 }
}

const dateLabelOf = (date: SearchDate, now: Date) => {
  if (isDays(date)) return DAYS_LABELS[date]
  const { year, month } = monthOf(date)
  return new Date(year, month, 1).toLocaleDateString('en-GB', {
    month: 'long',
    ...(year === now.getFullYear() ? {} : { year: 'numeric' }),
  })
}

/** The dates to choose from: the last days, then this month and the eleven before it. */
export const dateChoicesOf = (now: Date) => {
  const months = Array.from({ length: MONTHS_OFFERED }, (_, back): SearchDate => {
    const month = new Date(now.getFullYear(), now.getMonth() - back, 1)
    return `${month.getFullYear()}-${month.getMonth() + 1}`
  })
  return [...(Object.keys(DAYS_LABELS) as SearchDate[]), ...months].map((value) => ({
    value,
    label: dateLabelOf(value, now),
  }))
}

/** When a date filter starts, and when it ends, up to but not including it, as the message search takes them. */
export const dateRangeOf = (date: SearchDate, now: Date) => {
  const dayStart = (index: number) => withDay(new Date(new Date(now).setHours(0, 0, 0, 0)), index, now)
  const between = (since: Date, until: Date) => ({ since: since.toISOString(), until: until.toISOString() })
  if (date === 'today') return between(dayStart(0), dayStart(1))
  if (date === 'yesterday') return between(dayStart(-1), dayStart(0))
  if (date === 'last7') return between(dayStart(-6), dayStart(1))
  if (date === 'last30') return between(dayStart(-29), dayStart(1))
  const { year, month } = monthOf(date)
  return between(new Date(year, month, 1), new Date(year, month + 1, 1))
}

export const filtersOn = (filters: SearchFilters) =>
  (Object.keys(NO_FILTERS) as (keyof SearchFilters)[]).flatMap((key) =>
    filters[key] === null ? [] : [{ key, value: filters[key] } as SearchFilter],
  )

// What a filter's chip is named after. Each gives nothing for one this phone doesn't know
export type SearchNames = {
  personName: (userId: string) => string | undefined
  roomName: (roomId: string) => string | undefined
  labelName: (labelId: string) => string | undefined
  now: Date
}

/** A filter in words, such as "From Priya Patel", or null when whom or what it names is no longer here. */
export const filterLabelOf = ({ key, value }: SearchFilter, names: SearchNames) => {
  if (key === 'has') return HAS_LABELS[value]
  if (key === 'only') return ONLY_LABELS[value]
  if (key === 'date') return dateLabelOf(value, names.now)
  if (key === 'roomLabelId') return names.labelName(value) ?? null
  if (key === 'roomId') return names.roomName(value) ? `In ${names.roomName(value)}` : null
  return names.personName(value) ? `From ${names.personName(value)}` : null
}
