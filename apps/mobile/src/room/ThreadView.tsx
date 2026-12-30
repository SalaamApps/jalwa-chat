import type { MessageRow } from '@jalwa/client/queries/selectRoomMessages'
import useMarkRead from '@jalwa/hooks/useMarkRead'
import useThreadMessages from '@jalwa/hooks/useThreadMessages'
import { LegendList } from '@legendapp/list/react-native'
import { useIsFocused } from 'expo-router'
import type { ReactNode } from 'react'
import { StyleSheet, Text, View } from 'react-native'

import RoomHeader from './RoomHeader.tsx'
import timelineOf from '@jalwa/client/timelineOf'
import useBackButton from '../components/useBackButton.ts'
import useIsSyncCatchingUp from '../sync/useIsSyncCatchingUp.ts'
import useTheme from '../theme/useTheme.ts'

type Props = {
  roomId: string
  roomName: string
  rootId: string
  // In a task's private thread, whose it is; null for a thread everyone in the room reads
  threadUserId: string | null
  userId: string
  nameOf: (userId: string) => string
  renderMessage: (message: MessageRow, isFirstInRun: boolean, isLastInRun: boolean) => ReactNode
  // Redraws the rows when what they draw from changes, as the room's list does
  rowData: unknown
  // Above the composer, such as a private task thread's Hand in
  banner?: ReactNode
  composer: ReactNode
  onBack: () => void
}

const newestSeqOf = (messages: MessageRow[]) => Math.max(0, ...messages.map((message) => message.seq ?? 0))

/**
 * A thread: the message it hangs off, then its replies, with its own composer. It opens over the room, on a phone and
 * beside the list alike, and back, or Android's back button, returns to the room.
 */
const ThreadView = (props: Props) => {
  const { roomId, rootId, threadUserId, userId, onBack } = props
  const theme = useTheme()
  const { root, replies, isLoading } = useThreadMessages({ threadId: rootId, threadUserId })
  const isFocused = useIsFocused()
  const isCatchingUp = useIsSyncCatchingUp()
  useMarkRead({
    userId,
    roomId,
    threadId: rootId,
    threadUserId,
    newestSeq: isFocused && !isCatchingUp ? newestSeqOf(replies) : 0,
  })

  useBackButton(onBack)

  const title = threadUserId ? `Task thread with ${props.nameOf(threadUserId)}` : 'Thread'
  // No New messages line here: the thread's count is small, and it opens at its newest reply
  const items = [
    ...(root ? [{ type: 'root' as const, key: 'root', message: root }] : []),
    { type: 'count' as const, key: 'count' },
    ...timelineOf(replies, [], { userId, readSeq: Number.MAX_SAFE_INTEGER, now: new Date() }),
  ]

  return (
    <View style={[styles.screen, { backgroundColor: theme.chatBackground }]}>
      <RoomHeader name={title} subtitle={props.roomName} avatarName={props.roomName} onBack={onBack} />
      {!isLoading && (
        <LegendList
          style={styles.list}
          data={items}
          keyExtractor={(item) => item.key}
          estimatedItemSize={64}
          initialScrollIndex={Math.max(0, items.length - 1)}
          alignItemsAtEnd
          maintainScrollAtEnd
          recycleItems={false}
          extraData={props.rowData}
          renderItem={({ item }) => {
            if (item.type === 'root') return props.renderMessage(item.message, true, true)
            if (item.type === 'count') {
              return (
                <View style={[styles.count, { borderColor: theme.line }]}>
                  <Text style={[styles.countText, { color: theme.textMuted }]}>
                    {replies.length === 1 ? '1 reply' : `${replies.length} replies`}
                  </Text>
                </View>
              )
            }
            if (item.type === 'day') {
              return <Text style={[styles.day, { color: theme.textMuted }]}>{item.label}</Text>
            }
            if (item.type === 'message') return props.renderMessage(item.message, item.isFirstInRun, item.isLastInRun)
            return null
          }}
        />
      )}
      {isLoading && <View style={styles.list} />}
      {props.banner}
      {props.composer}
    </View>
  )
}

export default ThreadView

const styles = StyleSheet.create({
  screen: { flex: 1 },
  list: { flex: 1 },
  count: { marginHorizontal: 16, marginVertical: 10, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 8 },
  countText: { fontSize: 13, fontWeight: '600' },
  day: { fontSize: 12, fontWeight: '600', textAlign: 'center', marginVertical: 10 },
})
