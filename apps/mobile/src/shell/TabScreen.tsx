import type { ReactNode } from 'react'
import { StyleSheet, Text, View } from 'react-native'

import SplitView from './SplitView.tsx'
import TabHeader from './TabHeader.tsx'
import Icon, { type IconName } from '../components/Icon.tsx'
import type { SearchKind } from '@jalwa/client/searchItemsOf'
import useTheme from '../theme/useTheme.ts'
import UpdateNotice from '../updates/UpdateNotice.tsx'
import MiniPlayer from '../voice/MiniPlayer.tsx'
import RecordingBar from '../voice/RecordingBar.tsx'

type Props = {
  // The kind of result to put first in a search opened from here
  searchFirst?: SearchKind
  children: ReactNode
}

// A tab: the shared header over its list, beside the open room on a wide screen
const TabScreen = ({ searchFirst, children }: Props) => (
  <SplitView>
    <TabHeader searchFirst={searchFirst} />
    <MiniPlayer />
    <RecordingBar />
    <View style={styles.list}>{children}</View>
    <UpdateNotice />
  </SplitView>
)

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
