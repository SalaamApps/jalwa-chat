import * as SecureStore from 'expo-secure-store'
import { useCallback, useEffect, useState } from 'react'

const KEPT = 8

const keyNameOf = (userId: string) => `jalwa.recentSearches.${userId}`

// Signing out takes them with the account's database, as a shared phone's next person shouldn't see them
export const deleteRecentSearches = (userId: string) => SecureStore.deleteItemAsync(keyNameOf(userId))

/** Adds a search to the front of the recent ones, once, keeping the newest few. */
export const withRecent = (recent: string[], search: string) => {
  const trimmed = search.trim()
  if (!trimmed) return recent
  return [trimmed, ...recent.filter((each) => each.toLowerCase() !== trimmed.toLowerCase())].slice(0, KEPT)
}

/**
 * The account's last few searches on this phone, newest first, kept in secure storage, as they can say what someone
 * was looking for, and deleted on signing out.
 */
const useRecentSearches = (userId: string) => {
  const [recent, setRecent] = useState<string[]>([])

  useEffect(() => {
    let isCurrent = true
    SecureStore.getItemAsync(keyNameOf(userId))
      .then((stored) => {
        if (!isCurrent || !stored) return
        const parsed: unknown = JSON.parse(stored)
        if (Array.isArray(parsed)) setRecent(parsed.filter((each): each is string => typeof each === 'string'))
      })
      .catch((error: unknown) => {
        console.warn('[SEARCH] Could not read the recent searches', error)
      })
    return () => {
      isCurrent = false
    }
  }, [userId])

  const save = useCallback(
    (next: string[]) => {
      setRecent(next)
      SecureStore.setItemAsync(keyNameOf(userId), JSON.stringify(next)).catch((error: unknown) => {
        console.warn('[SEARCH] Could not keep the recent searches', error)
      })
    },
    [userId],
  )

  return {
    recent,
    remember: useCallback(
      (search: string) => {
        const next = withRecent(recent, search)
        if (next !== recent) save(next)
      },
      [recent, save],
    ),
    clear: useCallback(() => {
      save([])
    }, [save]),
  }
}

export default useRecentSearches
