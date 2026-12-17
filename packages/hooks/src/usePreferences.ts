import parseJsonColumn from '@jalwa/client/parseJsonColumn'
import selectPreferences from '@jalwa/client/queries/selectPreferences'
import { RoomSort, SavedSort, TaskSort } from '@jalwa/shared/preferences'
import { useQuery } from '@powersync/react'
import { useMemo } from 'react'

import useClientDatabase from './useClientDatabase.ts'

// The reactions offered first when the person has not chosen their own
export const DEFAULT_QUICK_REACTIONS = ['👍', '❤️', '😂', '🎉', '👀']

/**
 * The person's preferences, kept live: the row, null until they first save it, and its lists read from JSON, with
 * the app's quick reactions when they chose none.
 */
const usePreferences = () => {
  const db = useClientDatabase()
  const { data, isLoading, error } = useQuery(selectPreferences(db))
  const preferences = data[0] ?? null
  return useMemo(() => {
    const quickReactions = parseJsonColumn<string[]>(preferences?.quick_reactions ?? null, [])
    return {
      preferences,
      quickReactions: quickReactions.length > 0 ? quickReactions : DEFAULT_QUICK_REACTIONS,
      groupingGroupIds: parseJsonColumn<string[]>(preferences?.grouping_group_ids ?? null, []),
      // The room labels the person keeps as filter chips on their room list
      chipLabelIds: parseJsonColumn<string[]>(preferences?.chip_label_ids ?? null, []),
      // An order a newer app chose that this one doesn't know falls back to the first
      roomSort: orderOf(RoomSort, preferences?.room_sort, RoomSort.recent),
      savedSort: orderOf(SavedSort, preferences?.saved_sort, SavedSort.newest),
      taskSort: orderOf(TaskSort, preferences?.task_sort, TaskSort.due),
      isLoading,
      error,
    }
  }, [preferences, isLoading, error])
}

export default usePreferences

const orderOf = <T extends string>(choices: Record<string, T>, value: string | null | undefined, fallback: T): T =>
  Object.values(choices).find((choice) => choice === value) ?? fallback
