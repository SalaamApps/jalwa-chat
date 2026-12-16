import { Pressable, ScrollView, StyleSheet, Text } from 'react-native'

import type { RoomFilter } from '@jalwa/client/roomListItemsOf'
import useTheme from '../theme/useTheme.ts'

type Props = {
  filter: RoomFilter
  unread: number
  mentions: number
  // The room labels the person keeps as chips
  labels: { id: string; name: string }[]
  onChange: (filter: RoomFilter) => void
}

type ChipProps = { testID: string; label: string; isSelected: boolean; onPress: () => void }

export const Chip = ({ testID, label, isSelected, onPress }: ChipProps) => {
  const theme = useTheme()
  return (
    <Pressable
      testID={testID}
      style={[
        styles.chip,
        {
          borderColor: isSelected ? theme.text : theme.line,
          backgroundColor: isSelected ? theme.text : 'transparent',
        },
      ]}
      accessibilityRole='button'
      accessibilityState={{ selected: isSelected }}
      onPress={onPress}
    >
      <Text style={[styles.chipText, { color: isSelected ? theme.background : theme.text }]}>{label}</Text>
    </Pressable>
  )
}

// All, Unread and Mentions, then the person's label chips, scrolling sideways as Telegram's folders do
const RoomFilters = ({ filter, unread, mentions, labels, onChange }: Props) => {
  const chips: { filter: RoomFilter; label: string }[] = [
    { filter: 'all', label: 'All' },
    { filter: 'unread', label: unread > 0 ? `Unread ${unread}` : 'Unread' },
    { filter: 'mentions', label: mentions > 0 ? `@ Mentions ${mentions}` : '@ Mentions' },
    ...labels.map((label) => ({ filter: `label:${label.id}` as const, label: label.name })),
  ]

  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
      {chips.map((chip) => (
        <Chip
          key={chip.filter}
          testID={`rooms-filter-${chip.filter}`}
          label={chip.label}
          isSelected={filter === chip.filter}
          onPress={() => {
            // Tapping the chosen chip again goes back to all rooms
            onChange(filter === chip.filter ? 'all' : chip.filter)
          }}
        />
      ))}
    </ScrollView>
  )
}

export default RoomFilters

const styles = StyleSheet.create({
  chips: { gap: 8, paddingHorizontal: 16, paddingVertical: 10 },
  chip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  chipText: { fontSize: 14, fontWeight: '500' },
})
