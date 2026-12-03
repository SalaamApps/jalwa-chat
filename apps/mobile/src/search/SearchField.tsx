import { type ComponentRef, useRef } from 'react'
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native'

import Icon from '../components/Icon.tsx'
import useTheme from '../theme/useTheme.ts'

type Props = {
  words: string
  filterCount: number
  autoFocus: boolean
  onChange: (words: string) => void
  onClear: () => void
  onFilters: () => void
  onClose: () => void
}

// The search's box, holding its clear and filter buttons, with Cancel beside it on iPhone and back before it on Android
const SearchField = ({ words, filterCount, autoFocus, onChange, onClear, onFilters, onClose }: Props) => {
  const theme = useTheme()
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null)
  const isAndroid = Platform.OS === 'android'

  const handleClear = () => {
    onClear()
    inputRef.current?.focus()
  }

  return (
    <View style={styles.bar}>
      {isAndroid && (
        <Pressable
          testID='search-close'
          accessibilityRole='button'
          accessibilityLabel='Close search'
          hitSlop={10}
          onPress={onClose}
        >
          <Icon name='chevron-back' size={26} color={theme.text} />
        </Pressable>
      )}
      <View style={[styles.field, { backgroundColor: theme.surface }]}>
        <Icon name='search' size={16} color={theme.textMuted} />
        <TextInput
          ref={inputRef}
          testID='search-input'
          accessibilityLabel='Search'
          style={[styles.input, { color: theme.text }]}
          placeholder='Search'
          placeholderTextColor={theme.textMuted}
          returnKeyType='search'
          autoCapitalize='none'
          autoCorrect={false}
          // A tapped hashtag comes with its words, so its results come first
          autoFocus={autoFocus}
          value={words}
          onChangeText={onChange}
        />
        {(words !== '' || filterCount > 0) && (
          <Pressable
            testID='search-clear'
            accessibilityRole='button'
            accessibilityLabel='Clear the search'
            hitSlop={{ top: 13, bottom: 13, left: 13, right: 4 }}
            onPress={handleClear}
          >
            <Icon name='close-circle' size={18} color={theme.textMuted} />
          </Pressable>
        )}
        <Pressable
          testID='search-filters'
          accessibilityRole='button'
          accessibilityLabel={filterCount > 0 ? `Filters, ${filterCount} on` : 'Filters'}
          hitSlop={{ top: 13, bottom: 13, left: 4, right: 13 }}
          style={styles.filters}
          onPress={onFilters}
        >
          <Icon name='options' size={18} color={filterCount > 0 ? theme.accent : theme.textMuted} />
          {filterCount > 0 && <Text style={[styles.filterCount, { color: theme.accent }]}>{filterCount}</Text>}
        </Pressable>
      </View>
      {!isAndroid && (
        <Pressable testID='search-close' accessibilityRole='button' hitSlop={10} onPress={onClose}>
          <Text style={{ color: theme.accent, fontSize: 16 }}>Cancel</Text>
        </Pressable>
      )}
    </View>
  )
}

export default SearchField

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 8 },
  field: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    borderRadius: 999,
    height: 40,
  },
  input: { flex: 1, fontSize: 16, paddingVertical: 0 },
  filters: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  filterCount: { fontSize: 14, fontWeight: '700' },
})
