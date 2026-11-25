import { useMemo, useState } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'

import ReminderSheet from './ReminderSheet.tsx'
import SavedRow, { savedTextOf } from './SavedRow.tsx'
import useSavedRows from './useSavedRows.ts'
import SectionedSwipeList from '../components/SectionedSwipeList.tsx'
import { Chip } from '../rooms/RoomFilters.tsx'
import { EmptyTab } from '../shell/TabScreen.tsx'

// All, those with a reminder, or one room's
type SavedFilter = 'all' | 'reminder' | `room:${string}`

/**
 * The Saved tab: every saved message, the latest saved first, in every workspace, with chips for those with a
 * reminder and for each room. Swipe left to unsave; long-press to set or change a reminder.
 */
const SavedList = ({ search }: { search: string }) => {
  const { saved, isLoading, extraData, rowProps, changing, stopChanging } = useSavedRows()
  const { nameOf } = rowProps
  const [filter, setFilter] = useState<SavedFilter>('all')

  const rooms = useMemo(() => {
    const names = new Map(saved.flatMap((row) => (row.room_name ? [[row.room_id, row.room_name] as const] : [])))
    return [...names].sort(([, a], [, b]) => a.localeCompare(b))
  }, [saved])
  // A room chip stays only while something from that room is saved
  const shownFilter =
    filter.startsWith('room:') && !rooms.some(([roomId]) => `room:${roomId}` === filter) ? 'all' : filter

  const items = useMemo(() => {
    const query = search.trim().toLowerCase()
    return saved
      .filter((row) => {
        if (shownFilter === 'reminder' && !row.remind_at) return false
        if (shownFilter.startsWith('room:') && `room:${row.room_id}` !== shownFilter) return false
        if (!query) return true
        return (
          savedTextOf(row, nameOf).toLowerCase().includes(query) || (row.room_name ?? '').toLowerCase().includes(query)
        )
      })
      .map((row) => ({ type: 'saved' as const, key: row.id, saved: row }))
  }, [saved, shownFilter, search, nameOf])

  const chips: { filter: SavedFilter; label: string }[] = [
    { filter: 'all', label: 'All' },
    { filter: 'reminder', label: 'Has a reminder' },
    ...rooms.map(([roomId, name]) => ({ filter: `room:${roomId}` as const, label: name })),
  ]

  if (!isLoading && saved.length === 0) {
    return <EmptyTab icon='bookmark-outline' text='Hold a message and choose Save, and it will show here.' />
  }
  return (
    <View style={styles.list}>
      <SectionedSwipeList
        items={items}
        extraData={extraData}
        header={
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
            {chips.map((chip) => (
              <Chip
                key={chip.filter}
                testID={`saved-filter-${chip.label}`}
                label={chip.label}
                isSelected={shownFilter === chip.filter}
                onPress={() => {
                  setFilter(shownFilter === chip.filter ? 'all' : chip.filter)
                }}
              />
            ))}
          </ScrollView>
        }
        empty={<EmptyTab icon='bookmark-outline' text='Nothing saved matches.' />}
        renderRow={(row) => <SavedRow saved={row.saved} mode='saved' {...rowProps} />}
      />
      <ReminderSheet saved={changing} onClose={stopChanging} />
    </View>
  )
}

export default SavedList

const styles = StyleSheet.create({
  list: { flex: 1 },
  chips: { gap: 8, paddingHorizontal: 16, paddingVertical: 10 },
})
