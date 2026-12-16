import { useFocusEffect } from 'expo-router'
import * as SecureStore from 'expo-secure-store'
import { useCallback, useState } from 'react'

import { filtersOn, NO_FILTERS, type SearchFilters } from '@jalwa/client/searchFilters'

// Words with their filters, or a room or person opened straight from a search, each in its workspace
export type RecentSearch = { workspaceId: string } & (
  | { type: 'words'; words: string; filters: SearchFilters }
  | { type: 'room'; roomId: string }
  | { type: 'person'; userId: string }
)

// In each workspace
const KEPT = 5

const keyNameOf = (userId: string) => `jalwa.recentSearches.${userId}`

// Signing out takes them with the account's database, as a shared phone's next person shouldn't see them
export const deleteRecentSearches = (userId: string) => SecureStore.deleteItemAsync(keyNameOf(userId))

/** What to remember of a search that led to a message: nothing when it was only browsing, with no words or filters. */
export const recentOf = (search: {
  workspaceId: string
  words: string
  filters: SearchFilters
}): RecentSearch | null => {
  const words = search.words.trim()
  const on = filtersOn(search.filters)
  if (!words && on.length === 0) return null
  // Everything one person sent is what tapping them shows, so it's remembered as them
  if (!words && on.length === 1 && search.filters.authorUserId) {
    return { type: 'person', workspaceId: search.workspaceId, userId: search.filters.authorUserId }
  }
  return { type: 'words', workspaceId: search.workspaceId, words, filters: search.filters }
}

/** Tells recent searches apart: the same words in another case are the same search. */
export const recentKeyOf = (recent: RecentSearch) => {
  if (recent.type === 'room') return `${recent.workspaceId}:room:${recent.roomId}`
  if (recent.type === 'person') return `${recent.workspaceId}:person:${recent.userId}`
  const filters = filtersOn(recent.filters).map((filter) => `${filter.key}=${filter.value}`)
  return [recent.workspaceId, 'words', recent.words.toLowerCase(), ...filters].join(':')
}

/** Puts a search first, once, keeping each workspace's newest few. */
export const withRecent = (recents: RecentSearch[], recent: RecentSearch) => {
  const others = recents.filter((other) => recentKeyOf(other) !== recentKeyOf(recent))
  const isHere = (other: RecentSearch) => other.workspaceId === recent.workspaceId
  return [recent, ...others.filter(isHere)].slice(0, KEPT).concat(others.filter((other) => !isHere(other)))
}

/** The searches kept, leaving out anything that isn't one, such as the plain words an earlier version kept. */
export const readRecents = (stored: string | null): RecentSearch[] => {
  const parsed: unknown = JSON.parse(stored ?? '[]')
  if (!Array.isArray(parsed)) return []
  return parsed
    .filter((each): each is RecentSearch => typeof each === 'object' && each !== null && 'type' in each)
    .map((each) => (each.type === 'words' ? { ...each, filters: { ...NO_FILTERS, ...each.filters } } : each))
}

/**
 * The account's last few searches on this phone, newest first, kept in secure storage, as they can say what someone
 * was looking for, and deleted on signing out. They never leave the phone.
 */
const useRecentSearches = (userId: string) => {
  const [recents, setRecents] = useState<RecentSearch[]>([])

  // Read again on coming back, as a search opened from a room it led to keeps its own
  useFocusEffect(
    useCallback(() => {
      let isCurrent = true
      const load = async () => {
        try {
          const stored = readRecents(await SecureStore.getItemAsync(keyNameOf(userId)))
          if (isCurrent) setRecents(stored)
        } catch (error) {
          console.warn('[SEARCH] Could not read the recent searches', error)
        }
      }
      void load()
      return () => {
        isCurrent = false
      }
    }, [userId]),
  )

  // Read and written in one go, so two changes at once never lose one
  const change = useCallback(
    (edit: (recents: RecentSearch[]) => RecentSearch[]) => {
      try {
        const next = edit(readRecents(SecureStore.getItem(keyNameOf(userId))))
        SecureStore.setItem(keyNameOf(userId), JSON.stringify(next))
        setRecents(next)
      } catch (error) {
        console.warn('[SEARCH] Could not keep the recent searches', error)
      }
    },
    [userId],
  )

  return {
    recents,
    remember: useCallback(
      (recent: RecentSearch) => {
        change((current) => withRecent(current, recent))
      },
      [change],
    ),
    forget: useCallback(
      (recent: RecentSearch) => {
        change((current) => current.filter((other) => recentKeyOf(other) !== recentKeyOf(recent)))
      },
      [change],
    ),
    clear: useCallback(
      (workspaceId: string) => {
        change((current) => current.filter((other) => other.workspaceId !== workspaceId))
      },
      [change],
    ),
  }
}

export default useRecentSearches
