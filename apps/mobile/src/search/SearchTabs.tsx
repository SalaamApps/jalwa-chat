import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'

import { KIND_LABELS, type SearchKind } from '@jalwa/client/searchItemsOf'
import useTheme from '../theme/useTheme.ts'

type Props = {
  kinds: SearchKind[]
  kind: SearchKind | 'all'
  // How many were found, or nothing to show
  countOf: (kind: SearchKind) => string
  onChange: (kind: SearchKind | 'all') => void
}

// All, then each kind of result
const SearchTabs = ({ kinds, kind, countOf, onChange }: Props) => {
  const theme = useTheme()

  return (
    <View style={[styles.bar, { borderBottomColor: theme.line }]}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps='handled'
        contentContainerStyle={styles.tabs}
        accessibilityRole='tablist'
      >
        {(['all', ...kinds] as const).map((each) => {
          const isSelected = each === kind
          const label = each === 'all' ? 'All' : `${KIND_LABELS[each]} ${countOf(each)}`.trim()
          return (
            <Pressable
              key={each}
              testID={`search-tab-${each}`}
              style={[styles.tab, { borderBottomColor: isSelected ? theme.accent : 'transparent' }]}
              accessibilityRole='tab'
              accessibilityState={{ selected: isSelected }}
              onPress={() => {
                onChange(each)
              }}
            >
              <Text style={[styles.tabText, { color: isSelected ? theme.accent : theme.textMuted }]}>{label}</Text>
            </Pressable>
          )
        })}
      </ScrollView>
    </View>
  )
}

export default SearchTabs

const styles = StyleSheet.create({
  bar: { borderBottomWidth: StyleSheet.hairlineWidth },
  tabs: { paddingHorizontal: 8 },
  tab: { paddingHorizontal: 10, paddingVertical: 10, borderBottomWidth: 2 },
  tabText: { fontSize: 15, fontWeight: '600' },
})
