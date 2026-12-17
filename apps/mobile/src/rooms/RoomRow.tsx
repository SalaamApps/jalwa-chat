import messagePreviewOf from '@jalwa/client/messagePreviewOf'
import type { RoomListRow } from '@jalwa/client/queries/selectRoomList'
import { RoomPostPermission } from '@jalwa/shared/rooms'
import { StyleSheet, Text, View } from 'react-native'

import formatListTime from '@jalwa/client/formatListTime'
import LabelChips, { type ChipLabel } from './LabelChips.tsx'
import { isMutedAt } from '@jalwa/client/mutes'
import { hasUnread } from '@jalwa/client/roomListItemsOf'
import UnreadBadges from './UnreadBadges.tsx'
import Avatar from '../components/Avatar.tsx'
import isTaskDueSoon from '@jalwa/client/taskDueSoon'
import Icon from '../components/Icon.tsx'
import { draftPreviewOf } from '../room/composerDraft.ts'
import useTheme from '../theme/useTheme.ts'

type Props = {
  room: RoomListRow
  userId: string
  nameOf: (userId: string) => string
  // The room's labels, in its order
  labels: ChipLabel[]
  now: Date
  // "Priya is typing…" while someone types here, in place of the last message
  typing: string | null
  // A message the person wrote here was refused
  isNotSent: boolean
}

const firstNameOf = (name: string) => name.split(/\s+/)[0] ?? name

// "Sender: text" for the last message, or the room's description before anyone writes
// What the person left unsent here: the text, else a voice note or the photos and files
const draftOf = (room: RoomListRow) =>
  draftPreviewOf({ content: room.draft, files: room.draft_files, voice: room.draft_voice })

const previewOf = ({ room, userId, nameOf }: Pick<Props, 'room' | 'userId' | 'nameOf'>) => {
  if (!room.last_message_id) return { sender: null, text: room.description || 'No messages yet' }

  const text = messagePreviewOf(
    {
      content: room.last_content,
      attachmentKind: room.last_attachment_kind,
      attachmentCount: room.last_attachment_count,
      attachmentName: room.last_attachment_name,
      attachmentDurationMs: room.last_attachment_duration_ms,
      pollQuestion: room.last_poll_question,
      eventTitle: room.last_event_title,
      hasTask: Boolean(room.last_has_task),
    },
    nameOf,
  )
  const sender = room.last_author_user_id === userId ? 'You' : firstNameOf(nameOf(room.last_author_user_id ?? ''))
  return { sender, text }
}

/**
 * A room as the list shows it, as in WhatsApp: its avatar, name and marks, when the last message came, who wrote it
 * and what it says, the room's labels, a flag while a task waits on the person, red once one is due within two hours,
 * and what is unread.
 */
// The row's preview as one line, for screen readers, which hear the row as one label
export const previewTextOf = (props: Pick<Props, 'room' | 'userId' | 'nameOf' | 'typing' | 'isNotSent'>) => {
  if (props.typing) return props.typing
  const notSent = props.isNotSent ? 'Not sent. ' : ''
  const draft = draftOf(props.room)
  if (draft) return `${notSent}Draft: ${draft}`
  const preview = previewOf(props)
  const replies = props.room.new_thread_replies > 0 ? `. ${props.room.new_thread_replies} new in your threads` : ''
  return `${notSent}${preview.sender ? `${preview.sender}: ` : ''}${preview.text}${replies}`
}

const RoomRow = ({ room, userId, nameOf, labels, now, typing, isNotSent }: Props) => {
  const theme = useTheme()
  const isMuted = isMutedAt(room, now)
  const isUnread = hasUnread(room)
  const preview = previewOf({ room, userId, nameOf })
  const draft = draftOf(room)
  const time = room.last_created_at ? formatListTime(new Date(room.last_created_at), now) : ''
  const deletesOn =
    room.delete_at && new Date(room.delete_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })

  return (
    <View style={styles.row}>
      <Avatar name={room.name} color={labels[0]?.color ?? undefined} size={52} />
      <View style={[styles.body, { borderBottomColor: theme.line }]}>
        <View style={styles.line}>
          <View style={styles.name}>
            <Text style={[styles.nameText, { color: theme.text }]} numberOfLines={1}>
              {room.name}
            </Text>
            {room.post_permission === RoomPostPermission.admins && (
              <Icon name='megaphone-outline' size={13} color={theme.textMuted} />
            )}
            {room.auto_delete_hours !== null && <Icon name='timer-outline' size={13} color={theme.textMuted} />}
            {isMuted && <Icon name='notifications-off' size={13} color={theme.textMuted} />}
          </View>
          <Text style={[styles.time, { color: isUnread && !isMuted ? theme.accent : theme.textMuted }]}>{time}</Text>
        </View>
        <View style={styles.line}>
          <View style={styles.previewColumn}>
            {typing ? (
              <Text style={[styles.preview, styles.typing, { color: theme.accent }]} numberOfLines={1}>
                {typing}
              </Text>
            ) : (
              <Text style={[styles.preview, { color: theme.textMuted }]} numberOfLines={2}>
                {isNotSent && <Text style={{ color: theme.danger }}>Not sent · </Text>}
                {draft ? (
                  <>
                    <Text style={{ color: theme.danger }}>Draft: </Text>
                    {draft}
                  </>
                ) : (
                  <>
                    {preview.sender && <Text style={{ color: theme.text }}>{preview.sender}: </Text>}
                    {preview.text}
                  </>
                )}
              </Text>
            )}
            {room.new_thread_replies > 0 && (
              <Text style={[styles.replies, { color: theme.accent }]}>
                {room.new_thread_replies === 1 ? '1 new reply' : `${room.new_thread_replies} new replies`}
              </Text>
            )}
            {(labels.length > 0 || deletesOn) && (
              <View style={styles.labels}>
                <LabelChips labels={labels} />
                {deletesOn && (
                  <Text style={[styles.deletes, { color: theme.textMuted }]} numberOfLines={1}>
                    Deletes on {deletesOn}
                  </Text>
                )}
              </View>
            )}
          </View>
          <View style={styles.badges}>
            {Boolean(room.pinned) && !isUnread && <Icon name='pin' size={14} color={theme.textMuted} />}
            {room.waiting_tasks > 0 && (
              <Icon
                name='flag-outline'
                size={15}
                color={isTaskDueSoon(room.waiting_task_due_at, now) ? theme.danger : theme.textMuted}
              />
            )}
            <UnreadBadges
              unread={room.unread}
              isMentioned={Boolean(room.mentioned)}
              isMarkedUnread={Boolean(room.marked_unread)}
              isMuted={isMuted}
            />
          </View>
        </View>
      </View>
    </View>
  )
}

export default RoomRow

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 16, minHeight: 76 },
  body: {
    flex: 1,
    minWidth: 0,
    paddingVertical: 10,
    paddingRight: 16,
    gap: 3,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  line: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  name: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 5, minWidth: 0 },
  nameText: { fontSize: 16, fontWeight: '600', flexShrink: 1 },
  time: { fontSize: 13 },
  previewColumn: { flex: 1, minWidth: 0, gap: 4 },
  preview: { fontSize: 14, lineHeight: 19 },
  typing: { fontStyle: 'italic' },
  replies: { fontSize: 13, fontWeight: '600' },
  labels: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  deletes: { fontSize: 11 },
  badges: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingTop: 2 },
})
