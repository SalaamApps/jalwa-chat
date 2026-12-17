import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'

import {
  filterLabelOf,
  filtersOn,
  HAS_LABELS,
  ONLY_LABELS,
  type SearchFilter,
  type SearchNames,
} from '@jalwa/client/searchFilters'
import { type RecentSearch, recentKeyOf } from './useRecentSearches.ts'
import Avatar from '../components/Avatar.tsx'
import colorOfPerson from '@jalwa/client/colorOfPerson'
import Icon, { type IconName } from '../components/Icon.tsx'
import useTheme from '../theme/useTheme.ts'

const SHORTCUTS: { filter: SearchFilter; label: string; icon: IconName }[] = [
  { filter: { key: 'has', value: 'photos' }, label: HAS_LABELS.photos, icon: 'image-outline' },
  { filter: { key: 'has', value: 'files' }, label: HAS_LABELS.files, icon: 'document' },
  { filter: { key: 'has', value: 'voice' }, label: HAS_LABELS.voice, icon: 'mic' },
  { filter: { key: 'has', value: 'links' }, label: HAS_LABELS.links, icon: 'link-outline' },
  { filter: { key: 'has', value: 'polls' }, label: HAS_LABELS.polls, icon: 'stats-chart' },
  { filter: { key: 'only', value: 'mentions' }, label: ONLY_LABELS.mentions, icon: 'at' },
]

/** A recent search in words, such as "volcano · From Sam Patel", or null once what it names is no longer here. */
export const recentLabelOf = (recent: RecentSearch, names: SearchNames) => {
  if (recent.type === 'room') return names.roomName(recent.roomId) ?? null
  if (recent.type === 'person') return names.personName(recent.userId) ?? null
  const filters = filtersOn(recent.filters).map((filter) => filterLabelOf(filter, names))
  return filters.includes(null) ? null : [recent.words, ...filters].filter(Boolean).join(' · ')
}

type Props = {
  // The open workspace's
  recents: RecentSearch[]
  names: SearchNames
  // Every tag in the workspace's recent messages, A to Z
  tags: string[]
  onFilter: (filter: SearchFilter) => void
  onTag: (tag: string) => void
  onRecent: (recent: RecentSearch) => void
  onForget: (recent: RecentSearch) => void
  onClear: () => void
}

// Before anything is typed: what there is to look through, the last few searches, then the tags in use
const SearchStart = ({ recents, names, tags, onFilter, onTag, onRecent, onForget, onClear }: Props) => {
  const theme = useTheme()
  const labelled = recents.flatMap((recent) => {
    const label = recentLabelOf(recent, names)
    return label ? [{ recent, label }] : []
  })

  return (
    <ScrollView keyboardDismissMode='on-drag' keyboardShouldPersistTaps='handled'>
      <View style={styles.shortcuts}>
        {SHORTCUTS.map(({ filter, label, icon }) => (
          <Pressable
            key={label}
            testID={`search-shortcut-${filter.value}`}
            accessibilityRole='button'
            style={({ pressed }) => [styles.shortcut, { backgroundColor: pressed ? theme.pressed : theme.surface }]}
            onPress={() => {
              onFilter(filter)
            }}
          >
            <Icon name={icon} size={22} color={theme.accent} />
            <Text style={[styles.shortcutText, { color: theme.text }]}>{label}</Text>
          </Pressable>
        ))}
      </View>
      {labelled.length > 0 && (
        <View style={styles.title}>
          <Text style={[styles.titleText, { color: theme.textMuted }]} accessibilityRole='header'>
            Recent searches
          </Text>
          <Pressable
            testID='search-recent-clear'
            accessibilityRole='button'
            accessibilityLabel='Clear recent searches'
            hitSlop={12}
            onPress={onClear}
          >
            <Text style={{ color: theme.accent, fontWeight: '600' }}>Clear</Text>
          </Pressable>
        </View>
      )}
      {labelled.map(({ recent, label }) => (
        <View key={recentKeyOf(recent)} style={styles.recent}>
          <Pressable
            testID={`search-recent-${label}`}
            accessibilityRole='button'
            style={({ pressed }) => [styles.recentMain, pressed && { backgroundColor: theme.pressed }]}
            onPress={() => {
              onRecent(recent)
            }}
          >
            {recent.type === 'words' ? (
              <View style={styles.recentIcon}>
                <Icon name='time-outline' size={20} color={theme.textMuted} />
              </View>
            ) : (
              <Avatar
                name={label}
                size={30}
                color={recent.type === 'person' ? colorOfPerson(recent.userId) : undefined}
              />
            )}
            <Text style={[styles.recentText, { color: theme.text }]} numberOfLines={1}>
              {label}
            </Text>
          </Pressable>
          <Pressable
            testID={`search-forget-${label}`}
            accessibilityRole='button'
            accessibilityLabel={`Forget ${label}`}
            style={styles.forget}
            onPress={() => {
              onForget(recent)
            }}
          >
            <Icon name='close' size={16} color={theme.textMuted} />
          </Pressable>
        </View>
      ))}
      {tags.length > 0 && (
        <>
          <View style={styles.title}>
            <Text style={[styles.titleText, { color: theme.textMuted }]} accessibilityRole='header'>
              Tags
            </Text>
          </View>
          <View style={styles.tags}>
            {tags.map((tag) => (
              <Pressable
                key={tag}
                testID={`search-tag-${tag}`}
                accessibilityRole='button'
                accessibilityLabel={`Search for #${tag}`}
                style={({ pressed }) => [styles.tag, { backgroundColor: pressed ? theme.pressed : theme.surface }]}
                onPress={() => {
                  onTag(tag)
                }}
              >
                <Text style={[styles.tagText, { color: theme.accent }]}>#{tag}</Text>
              </Pressable>
            ))}
          </View>
        </>
      )}
    </ScrollView>
  )
}

export default SearchStart

const styles = StyleSheet.create({
  shortcuts: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 16, paddingVertical: 12 },
  // Three to a row
  shortcut: {
    flexGrow: 1,
    flexBasis: '30%',
    alignItems: 'center',
    gap: 6,
    borderRadius: 14,
    paddingHorizontal: 6,
    paddingVertical: 12,
  },
  shortcutText: { fontSize: 14, fontWeight: '500', textAlign: 'center' },
  title: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 4,
  },
  titleText: { fontSize: 13, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.6 },
  recent: { flexDirection: 'row', alignItems: 'center' },
  recentMain: {
    flex: 1,
    minWidth: 0,
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingLeft: 16,
  },
  recentIcon: { width: 30, alignItems: 'center' },
  recentText: { flex: 1, fontSize: 16 },
  forget: { width: 52, height: 48, alignItems: 'center', justifyContent: 'center' },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 16, paddingTop: 6, paddingBottom: 24 },
  tag: { minHeight: 40, justifyContent: 'center', borderRadius: 20, paddingHorizontal: 14 },
  tagText: { fontSize: 15, fontWeight: '500' },
})
