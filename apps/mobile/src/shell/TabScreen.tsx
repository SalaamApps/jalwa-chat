import { type ReactNode, useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'

import SplitView from './SplitView.tsx'
import TabHeader from './TabHeader.tsx'
import Icon, { type IconName } from '../components/Icon.tsx'
import useTheme from '../theme/useTheme.ts'
import MiniPlayer from '../voice/MiniPlayer.tsx'

type Props = {
  // What the header's search looks through, such as "Search rooms"
  searchLabel: string
  // The tab's list, given what the person typed in the header's search, whether they're in it, and a way to fill it
  children: (search: string, searching: { isFocused: boolean; setSearch: (search: string) => void }) => ReactNode
}

// A tab: the shared header over its list, beside the open room on a wide screen
const TabScreen = ({ searchLabel, children }: Props) => {
  const [search, setSearch] = useState('')
  const [isFocused, setFocused] = useState(false)

  return (
    <SplitView>
      <TabHeader searchLabel={searchLabel} search={search} onSearch={setSearch} onSearchFocus={setFocused} />
      <MiniPlayer />
      <View style={styles.list}>{children(search, { isFocused, setSearch })}</View>
    </SplitView>
  )
}

export default TabScreen

// What a tab shows with nothing in it
export const EmptyTab = ({ icon, text }: { icon: IconName; text: string }) => {
  const theme = useTheme()

  return (
    <View style={styles.empty}>
      <Icon name={icon} size={44} color={theme.textMuted} />
      <Text style={[styles.emptyText, { color: theme.textMuted }]}>{text}</Text>
    </View>
  )
}

const styles = StyleSheet.create({
  list: { flex: 1 },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 32 },
  emptyText: { fontSize: 16, textAlign: 'center' },
})
