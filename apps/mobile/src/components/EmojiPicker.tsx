import { LegendList } from '@legendapp/list/react-native'
import { useMemo, useState } from 'react'
import { Pressable, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native'
import groups from 'unicode-emoji-json/data-by-group.json'

import emojiRowsOf from '@jalwa/client/emojiRowsOf'
import Icon from './Icon.tsx'
import useTheme from '../theme/useTheme.ts'

type Props = {
  onPick: (emoji: string) => void
  height: number
}

const CELL = 44

// Every emoji, by group, with a search by name. A panel, so it can sit in a sheet or over the focus view
const EmojiPicker = ({ onPick, height }: Props) => {
  const theme = useTheme()
  const { width } = useWindowDimensions()
  const [search, setSearch] = useState('')
  const columns = Math.max(6, Math.floor(Math.min(width, 640) / CELL) - 1)
  const rows = useMemo(() => emojiRowsOf(groups, search, columns), [search, columns])

  return (
    <View style={[styles.panel, { height, backgroundColor: theme.surfaceRaised }]}>
      <View style={[styles.search, { backgroundColor: theme.surface }]}>
        <Icon name='search' size={16} color={theme.textMuted} />
        <TextInput
          testID='emoji-search'
          accessibilityLabel='Search emoji'
          placeholder='Search emoji'
          placeholderTextColor={theme.textMuted}
          style={[styles.searchInput, { color: theme.text }]}
          value={search}
          onChangeText={setSearch}
        />
      </View>
      <LegendList
        data={rows}
        keyExtractor={(row) => row.key}
        // Headings are shorter than a row of emoji
        estimatedItemSize={36}
        // Rows hold nothing of their own, so reusing them is safe and quicker
        recycleItems
        keyboardShouldPersistTaps='always'
        renderItem={({ item }) =>
          item.title ? (
            <Text style={[styles.title, { color: theme.textMuted }]}>{item.title}</Text>
          ) : (
            <View style={styles.row}>
              {item.emojis.map((emoji) => (
                <Pressable
                  key={emoji}
                  testID={`emoji-${emoji}`}
                  accessibilityRole='button'
                  accessibilityLabel={emoji}
                  style={({ pressed }) => [styles.cell, pressed && { backgroundColor: theme.pressed }]}
                  onPress={() => {
                    onPick(emoji)
                  }}
                >
                  <Text style={styles.emoji}>{emoji}</Text>
                </Pressable>
              ))}
            </View>
          )
        }
      />
    </View>
  )
}

export default EmojiPicker

const styles = StyleSheet.create({
  panel: { borderTopLeftRadius: 18, borderTopRightRadius: 18, paddingTop: 12, paddingHorizontal: 8 },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 999,
    paddingHorizontal: 12,
    height: 38,
    marginHorizontal: 4,
    marginBottom: 6,
  },
  searchInput: { flex: 1, fontSize: 16 },
  title: { fontSize: 13, fontWeight: '600', paddingHorizontal: 6, paddingTop: 10, paddingBottom: 4 },
  row: { flexDirection: 'row' },
  cell: { width: CELL, height: CELL, alignItems: 'center', justifyContent: 'center', borderRadius: 8 },
  emoji: { fontSize: 28 },
})
