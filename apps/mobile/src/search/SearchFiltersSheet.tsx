import { LegendList } from '@legendapp/list/react-native'
import { type ReactNode, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native'

import {
  dateChoicesOf,
  filtersOn,
  HAS_LABELS,
  NO_FILTERS,
  ONLY_LABELS,
  type SearchFilter,
  type SearchFilters,
  type SearchNames,
} from '@jalwa/client/searchFilters'
import Button from '../components/Button.tsx'
import Icon from '../components/Icon.tsx'
import Sheet from '../components/Sheet.tsx'
import SheetAction from '../components/SheetAction.tsx'
import { Chip } from '../rooms/RoomFilters.tsx'
import useTheme from '../theme/useTheme.ts'

type Props = {
  isShown: boolean
  filters: SearchFilters
  people: { userId: string; name: string }[]
  rooms: { room_id: string; name: string }[]
  labels: { id: string; name: string }[]
  names: SearchNames
  onChange: (filters: SearchFilters) => void
  onClose: () => void
}

// The most of the window the filters take, so the results still show behind them
const HEIGHT_SHARE = 0.55

const PICKER_ICONS = { authorUserId: 'person-outline', roomId: 'chatbubbles-outline' } as const

const entriesOf = <Key extends string>(labels: Record<Key, string>) =>
  (Object.keys(labels) as Key[]).map((value) => ({ value, label: labels[value] }))

/**
 * Every filter in one sheet: who sent it and which room, each picked from a list in the same sheet, then chips for the
 * rest. The results behind it change as they are chosen.
 */
const SearchFiltersSheet = ({ isShown, filters, people, rooms, labels, names, onChange, onClose }: Props) => {
  const theme = useTheme()
  const { height } = useWindowDimensions()
  const [picking, setPicking] = useState<'authorUserId' | 'roomId' | null>(null)

  // One height whichever page shows, as the platform's sheet doesn't follow its content
  const pageStyle = { height: height * HEIGHT_SHARE }
  const choices =
    picking === 'roomId'
      ? rooms.map((room) => ({ id: room.room_id, name: room.name }))
      : people.map((person) => ({ id: person.userId, name: person.name }))

  const handleClose = () => {
    setPicking(null)
    onClose()
  }

  const handlePick = (filter: Partial<SearchFilters>) => {
    setPicking(null)
    onChange({ ...filters, ...filter })
  }

  const renderGroup = (title: string, children: ReactNode) => (
    <View style={styles.group}>
      <Text style={[styles.groupTitle, { color: theme.textMuted }]} accessibilityRole='header'>
        {title}
      </Text>
      <View style={styles.chips}>{children}</View>
    </View>
  )

  // Tapping the chosen one again takes it off
  const renderChip = ({ key, value }: SearchFilter, label: string) => (
    <Chip
      key={value}
      testID={`search-filter-${label}`}
      label={label}
      isSelected={filters[key] === value}
      onPress={() => {
        onChange({ ...filters, [key]: filters[key] === value ? null : value })
      }}
    />
  )

  const renderPicker = (key: 'authorUserId' | 'roomId', title: string, anyone: string) => {
    const value = filters[key]
    const nameOf = key === 'roomId' ? names.roomName : names.personName
    return (
      <Pressable
        testID={`search-pick-${key === 'roomId' ? 'room' : 'person'}`}
        style={[styles.picker, { borderBottomColor: theme.line }]}
        accessibilityRole='button'
        onPress={() => {
          setPicking(key)
        }}
      >
        <Text style={[styles.pickerTitle, { color: theme.text }]}>{title}</Text>
        <Text style={[styles.pickerValue, { color: value ? theme.accent : theme.textMuted }]} numberOfLines={1}>
          {value ? nameOf(value) : anyone}
        </Text>
        <Icon name='chevron-forward' size={16} color={theme.textMuted} />
      </Pressable>
    )
  }

  return (
    <Sheet visible={isShown} onClose={handleClose}>
      <View style={styles.title}>
        {picking && (
          <Pressable
            testID='search-filters-back'
            accessibilityRole='button'
            accessibilityLabel='Back to filters'
            hitSlop={10}
            onPress={() => {
              setPicking(null)
            }}
          >
            <Icon name='chevron-back' size={24} color={theme.accent} />
          </Pressable>
        )}
        <Text style={[styles.titleText, { color: theme.text }]} accessibilityRole='header'>
          {picking ? { authorUserId: 'From', roomId: 'In' }[picking] : 'Filters'}
        </Text>
        {!picking && filtersOn(filters).length > 0 && (
          <Pressable
            testID='search-filters-clear'
            accessibilityRole='button'
            hitSlop={10}
            onPress={() => {
              onChange(NO_FILTERS)
            }}
          >
            <Text style={{ color: theme.accent, fontSize: 16, fontWeight: '600' }}>Clear all</Text>
          </Pressable>
        )}
      </View>
      {picking ? (
        <View style={pageStyle}>
          <LegendList
            // Each list starts at its top
            key={picking}
            data={choices}
            keyExtractor={(choice) => choice.id}
            estimatedItemSize={46}
            recycleItems
            extraData={filters}
            renderItem={({ item }) => (
              <SheetAction
                testID={`search-pick-${item.name}`}
                icon={filters[picking] === item.id ? 'checkmark' : PICKER_ICONS[picking]}
                label={item.name}
                onPress={() => {
                  handlePick({ [picking]: filters[picking] === item.id ? null : item.id })
                }}
              />
            )}
          />
        </View>
      ) : (
        <ScrollView style={pageStyle}>
          {renderPicker('authorUserId', 'From', 'Anyone')}
          {renderPicker('roomId', 'In', 'Any room')}
          {renderGroup(
            'Has',
            entriesOf(HAS_LABELS).map(({ value, label }) => renderChip({ key: 'has', value }, label)),
          )}
          {renderGroup(
            'Only',
            entriesOf(ONLY_LABELS).map(({ value, label }) => renderChip({ key: 'only', value }, label)),
          )}
          {renderGroup(
            'Date',
            dateChoicesOf(names.now).map(({ value, label }) => renderChip({ key: 'date', value }, label)),
          )}
          {labels.length > 0 &&
            renderGroup(
              'Rooms labelled',
              labels.map((label) => renderChip({ key: 'roomLabelId', value: label.id }, label.name)),
            )}
        </ScrollView>
      )}
      {!picking && <Button testID='search-filters-done' label='Show results' onPress={handleClose} />}
    </Sheet>
  )
}

export default SearchFiltersSheet

const styles = StyleSheet.create({
  title: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6 },
  titleText: { flex: 1, fontSize: 18, fontWeight: '700' },
  picker: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 48,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  pickerTitle: { fontSize: 16 },
  pickerValue: { flex: 1, fontSize: 16, textAlign: 'right' },
  group: { gap: 8, paddingTop: 16 },
  groupTitle: { fontSize: 13, fontWeight: '600' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
})
