import { dateChoicesOf, HAS_LABELS, type SearchFilter, type SearchFilters } from './searchFilters.ts'
import { hasWordStartingWith } from './searchWords.ts'

// A filter the last words typed could mean, and the words left once it is one
export type Suggestion = { filter: SearchFilter; rest: string }

type Options = {
  filters: SearchFilters
  people: { userId: string; name: string }[]
  rooms: { room_id: string; name: string }[]
  now: Date
}

const SUGGESTIONS_MAX = 4
// Fewer letters start too many names
const SHORTEST_TYPED = 3
// "Last 30 days" is three words
const WORDS_MAX = 3

/**
 * The filters the end of a search could mean: people, dates, what a message has, and rooms, the longest match first.
 * One already on isn't offered again.
 *
 * @example
 * suggestionsOf('trip pri', options) // From Priya Patel, keeping "trip"
 */
const suggestionsOf = (search: string, { filters, people, rooms, now }: Options) => {
  const words = search.trim().split(/\s+/).filter(Boolean)
  const startsWith = (label: string, typed: string) => label.toLowerCase().startsWith(typed.toLowerCase())

  const found = Array.from({ length: Math.min(WORDS_MAX, words.length) }, (_, index) => {
    const size = Math.min(WORDS_MAX, words.length) - index
    const typed = words.slice(-size).join(' ')
    if (typed.length < SHORTEST_TYPED) return []
    const matching: SearchFilter[] = [
      ...people
        .filter((person) => hasWordStartingWith(person.name, typed))
        .map((person) => ({ key: 'authorUserId' as const, value: person.userId })),
      ...dateChoicesOf(now)
        .filter((date) => startsWith(date.label, typed))
        .map((date) => ({ key: 'date' as const, value: date.value })),
      ...(Object.keys(HAS_LABELS) as (keyof typeof HAS_LABELS)[])
        .filter((has) => startsWith(HAS_LABELS[has], typed))
        .map((has) => ({ key: 'has' as const, value: has })),
      ...rooms
        .filter((room) => hasWordStartingWith(room.name, typed))
        .map((room) => ({ key: 'roomId' as const, value: room.room_id })),
    ]
    return matching.map((filter): Suggestion => ({ filter, rest: words.slice(0, -size).join(' ') }))
  }).flat()

  return found
    .filter(
      ({ filter }, index) =>
        filters[filter.key] === null && found.findIndex((other) => other.filter.value === filter.value) === index,
    )
    .slice(0, SUGGESTIONS_MAX)
}

export default suggestionsOf
