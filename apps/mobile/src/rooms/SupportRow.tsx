import type useSupportInbox from '@jalwa/hooks/useSupportInbox'
import { StyleSheet, Text, View } from 'react-native'

import UnreadBadges from './UnreadBadges.tsx'
import Avatar from '../components/Avatar.tsx'
import SwipeRow from '../components/SwipeRow.tsx'
import { useOpenRoom, useSelectedRoomId } from '../shell/SplitView.tsx'
import useTheme from '../theme/useTheme.ts'

type Props = {
  conversation: ReturnType<typeof useSupportInbox>['data'][number]
  nameOf: (userId: string) => string
}

// A support conversation in the admins' inbox: who wrote, and whether they wait for an answer
const SupportRow = ({ conversation, nameOf }: Props) => {
  const theme = useTheme()
  const openRoom = useOpenRoom()
  const isSelected = useSelectedRoomId() === conversation.room_id
  const name = nameOf(conversation.user_id)

  return (
    <SwipeRow
      testID={`support-${name}`}
      accessibilityLabel={`${name}${conversation.waiting ? ', waiting for an answer' : ''}`}
      resetKey={conversation.room_id}
      background={isSelected ? `${theme.accent}1f` : theme.background}
      onPress={() => {
        openRoom(conversation.room_id)
      }}
    >
      <View style={styles.row}>
        <Avatar name={name} size={44} />
        <View style={[styles.body, { borderBottomColor: theme.line }]}>
          <View style={styles.text}>
            <Text style={[styles.name, { color: theme.text }]} numberOfLines={1}>
              {name}
            </Text>
            {Boolean(conversation.waiting) && (
              <Text style={[styles.waiting, { color: theme.accent }]}>Waiting for an answer</Text>
            )}
          </View>
          <UnreadBadges unread={conversation.unread} isMentioned={false} isMarkedUnread={false} isMuted={false} />
        </View>
      </View>
    </SwipeRow>
  )
}

export default SupportRow

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 16, minHeight: 64 },
  body: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 10,
    paddingRight: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  text: { flex: 1, minWidth: 0, gap: 2 },
  name: { fontSize: 16, fontWeight: '600' },
  waiting: { fontSize: 13 },
})
