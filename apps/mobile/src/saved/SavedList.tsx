import { useMemo, useState } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'

import ReminderSheet from './ReminderSheet.tsx'
import SavedRow from './SavedRow.tsx'
import useSavedRows from './useSavedRows.ts'
import SectionedSwipeList from '../components/SectionedSwipeList.tsx'
import { Chip } from '../rooms/RoomFilters.tsx'
import { EmptyTab } from '../shell/TabScreen.tsx'

// All, or one room's
type SavedFilter = 'all' | `room:${string}`

/**
 * The Saved tab: every message saved without a reminder, the latest saved first, in every workspace, with a chip for
 * each room. Those with a reminder are in the Reminders tab. Swipe left to unsave; long-press to add a reminder, which
 * moves it to Reminders.
 */
const SavedList = () => {
  const { saved: savedAndReminders, isLoading, extraData, rowProps, changing, stopChanging, undoBar } = useSavedRows()
  const saved = useMemo(() => savedAndReminders.filter((row) => !row.remind_at), [savedAndReminders])
  const [filter, setFilter] = useState<SavedFilter>('all')

  const rooms = useMemo(() => {
    const names = new Map(saved.flatMap((row) => (row.room_name ? [[row.room_id, row.room_name] as const] : [])))
    return [...names].sort(([, a], [, b]) => a.localeCompare(b))
  }, [saved])
  // A room chip stays only while something from that room is saved
  const shownFilter =
    filter.startsWith('room:') && !rooms.some(([roomId]) => `room:${roomId}` === filter) ? 'all' : filter

  const items = useMemo(() => {
    return saved
      .filter((row) => shownFilter === 'all' || `room:${row.room_id}` === shownFilter)
      .map((row) => ({ type: 'saved' as const, key: row.id, saved: row }))
  }, [saved, shownFilter])

  const chips: { filter: SavedFilter; label: string }[] = [
    { filter: 'all', label: 'All' },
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
      {undoBar}
    </View>
  )
}

export default SavedList

const styles = StyleSheet.create({
  list: { flex: 1 },
  chips: { gap: 8, paddingHorizontal: 16, paddingVertical: 10 },
})
