import type { FileSearchRow } from '@jalwa/client/fileSearch'
import type { MessageSearchRow } from '@jalwa/client/messageSearch'
import parseJsonColumn from '@jalwa/client/parseJsonColumn'
import type { RoomListRow } from '@jalwa/client/queries/selectRoomList'
import type { SavedMessageRow } from '@jalwa/client/queries/selectSavedMessages'
import { AttachmentKind } from '@jalwa/shared/messages'
import { LegendList } from '@legendapp/list/react-native'
import { type ReactElement, type ReactNode, useMemo } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import MarkedText, { plainOf } from './MarkedText.tsx'
import resultTextOf from './resultTextOf.ts'
import { PHOTO_COLUMNS, type SearchItem, type SearchKind } from './searchItemsOf.ts'
import { markWords, wordsIn } from './searchWords.ts'
import { formatDuration, formatSize } from '../attachments/pickedFiles.ts'
import PhotoTile from '../attachments/PhotoTile.tsx'
import Avatar from '../components/Avatar.tsx'
import colorOfPerson from '../components/colorOfPerson.ts'
import Icon from '../components/Icon.tsx'
import formatListTime from '../rooms/formatListTime.ts'
import type taskSummaryOf from '../tasks/taskSummaryOf.ts'
import useTheme from '../theme/useTheme.ts'

type Place = Pick<FileSearchRow, 'room_id' | 'thread_id' | 'thread_user_id'> & { messageId: string }

type Props = {
  items: SearchItem[]
  words: string
  userId: string
  rooms: RoomListRow[]
  labels: { id: string; name: string; color: string | null }[]
  savedByMessage: Map<string, SavedMessageRow>
  // A task's due time and where it is, by its message
  taskSummaries: Map<string, ReturnType<typeof taskSummaryOf>>
  now: Date
  nameOf: (userId: string | null) => string
  footer: ReactElement | null
  onOpenRoom: (roomId: string) => void
  onHoldRoom: (room: RoomListRow) => void
  onOpenPerson: (userId: string) => void
  onOpenMessage: (place: Place) => void
  onSeeAll: (kind: SearchKind) => void
  onEndReached: () => void
}

const placeOf = (file: FileSearchRow): Place => ({ ...file, messageId: file.message_id })

/**
 * What a search found, under the headings searchItemsOf gives it. Messages and tasks read like the room list: the
 * room, when, who and what. Photos are a grid. Each opens its room at the message.
 */
const SearchResultList = (props: Props) => {
  const { items, userId, rooms, labels, savedByMessage, taskSummaries, now, nameOf, onOpenMessage } = props
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const words = useMemo(() => wordsIn(props.words), [props.words])
  const labelsById = useMemo(() => new Map(labels.map((label) => [label.id, label])), [labels])
  // A room's own labels, the first of which colours its avatar, as in the room list
  const labelsByRoom = useMemo(
    () =>
      new Map(
        rooms.map((room) => [
          room.room_id,
          parseJsonColumn<string[]>(room.label_ids, []).flatMap((labelId) => labelsById.get(labelId) ?? []),
        ]),
      ),
    [rooms, labelsById],
  )

  const timeOf = (row: { created_at: string | null }) =>
    row.created_at ? formatListTime(new Date(row.created_at), now) : ''
  const whoOf = (authorId: string | null) => (authorId === userId ? 'You' : nameOf(authorId))
  const colorOfRoom = (roomId: string) => labelsByRoom.get(roomId)?.[0]?.color ?? undefined

  const renderRow = (
    row: { testID: string; label: string; avatar: ReactNode; isTall?: boolean; hint?: string },
    body: ReactNode,
    onPress: () => void,
    onLongPress?: () => void,
  ) => (
    <Pressable
      testID={row.testID}
      accessibilityRole='button'
      accessibilityLabel={row.label}
      accessibilityHint={row.hint}
      style={({ pressed }) => [styles.row, row.isTall && styles.tall, pressed && { backgroundColor: theme.pressed }]}
      onPress={onPress}
      onLongPress={onLongPress}
    >
      {row.avatar}
      <View style={[styles.body, { borderBottomColor: theme.line }]}>{body}</View>
    </Pressable>
  )

  const renderRoom = (room: RoomListRow) => {
    const about = [room.hidden && 'Hidden', ...(labelsByRoom.get(room.room_id) ?? []).map((label) => label.name)]
      .filter(Boolean)
      .join(' · ')
    return renderRow(
      {
        testID: `search-room-${room.name}`,
        label: [room.name, about].filter(Boolean).join('. '),
        avatar: <Avatar name={room.name} color={colorOfRoom(room.room_id)} size={40} />,
      },
      <>
        <Text style={[styles.title, { color: theme.text }]} numberOfLines={1}>
          <MarkedText text={markWords(room.name, words)} />
        </Text>
        {about !== '' && (
          <Text style={[styles.meta, { color: theme.textMuted }]} numberOfLines={1}>
            {about}
          </Text>
        )}
      </>,
      () => {
        props.onOpenRoom(room.room_id)
      },
      () => {
        props.onHoldRoom(room)
      },
    )
  }

  const renderPerson = (person: { userId: string; name: string }) =>
    renderRow(
      {
        testID: `search-person-${person.name}`,
        label: person.name,
        hint: 'Shows their messages',
        avatar: <Avatar name={person.name} color={colorOfPerson(person.userId)} size={40} />,
      },
      <Text style={[styles.title, { color: theme.text }]} numberOfLines={1}>
        <MarkedText text={markWords(person.name, words)} />
      </Text>,
      () => {
        props.onOpenPerson(person.userId)
      },
    )

  const renderMessage = (message: MessageSearchRow) => {
    const room = message.room_name ?? 'A room'
    const text = resultTextOf(message, words, nameOf)
    const who = whoOf(message.author_user_id)
    const time = timeOf(message)
    const task = message.has_task ? (taskSummaries.get(message.id)?.text ?? 'Task') : null
    const saved = savedByMessage.get(message.id)
    const hasReminder = Boolean(saved?.remind_at && !saved.completed_at)
    const mark = hasReminder ? 'Reminder set' : 'Saved'
    return renderRow(
      {
        testID: `search-message-${message.id}`,
        label: [`${room}, ${who}: ${plainOf(text)}`, task, saved && mark, time].filter(Boolean).join('. '),
        hint: 'Opens it in its room',
        avatar: <Avatar name={room} color={colorOfRoom(message.room_id)} size={44} />,
        isTall: true,
      },
      <>
        <View style={styles.line}>
          <Text style={[styles.title, styles.grow, { color: theme.text }]} numberOfLines={1}>
            {room}
          </Text>
          {saved && <Icon name={hasReminder ? 'alarm' : 'bookmark'} size={13} color={theme.textMuted} />}
          <Text style={[styles.meta, { color: theme.textMuted }]}>{time}</Text>
        </View>
        <Text style={[styles.text, { color: theme.textMuted }]} numberOfLines={2}>
          <Text style={{ color: theme.text }}>{who.split(' ')[0]}: </Text>
          <MarkedText text={text} />
        </Text>
        {task && (
          <View style={styles.task}>
            <Icon name='checkbox-outline' size={14} color={theme.accent} />
            <Text style={[styles.meta, styles.grow, { color: theme.accent }]} numberOfLines={1}>
              {task}
            </Text>
          </View>
        )}
      </>,
      () => {
        onOpenMessage({ ...message, messageId: message.id })
      },
    )
  }

  const renderFile = (file: FileSearchRow) => {
    const isVoice = file.kind === AttachmentKind.audio
    const name = isVoice ? `Voice note · ${formatDuration(file.duration_ms ?? 0)}` : markWords(file.name, words)
    const size = !isVoice && file.size_bytes !== null && formatSize(file.size_bytes)
    const about = [`${whoOf(file.author_user_id)} in ${file.room_name ?? 'a room'}`, size].filter(Boolean).join(' · ')
    return renderRow(
      {
        testID: `search-file-${file.name}`,
        label: [plainOf(name), about, timeOf(file)].join('. '),
        hint: 'Opens the message it is on',
        avatar: (
          <View style={[styles.fileIcon, { backgroundColor: `${theme.accent}22` }]}>
            <Icon name={isVoice ? 'mic' : 'document'} size={21} color={theme.accent} />
          </View>
        ),
      },
      <>
        <View style={styles.line}>
          <Text style={[styles.title, styles.grow, { color: theme.text }]} numberOfLines={1}>
            <MarkedText text={name} />
          </Text>
          <Text style={[styles.meta, { color: theme.textMuted }]}>{timeOf(file)}</Text>
        </View>
        <Text style={[styles.meta, { color: theme.textMuted }]} numberOfLines={1}>
          {about}
        </Text>
      </>,
      () => {
        onOpenMessage(placeOf(file))
      },
    )
  }

  const renderItem = (item: SearchItem) => {
    if (item.type === 'room') return renderRoom(item.room)
    if (item.type === 'person') return renderPerson(item)
    if (item.type === 'message') return renderMessage(item.message)
    if (item.type === 'file') return renderFile(item.file)
    if (item.type === 'photos') {
      return (
        <View style={styles.photos}>
          {Array.from({ length: PHOTO_COLUMNS }, (_, column) => {
            const photo = item.files[column]
            if (!photo) return <View key={column} style={styles.photo} />
            return (
              <PhotoTile
                key={photo.id}
                attachment={photo}
                about={`${whoOf(photo.author_user_id)} in ${photo.room_name ?? 'a room'}, ${timeOf(photo)}`}
                style={[styles.photo, { backgroundColor: theme.surface }]}
                onPress={() => {
                  onOpenMessage(placeOf(photo))
                }}
              />
            )
          })}
        </View>
      )
    }
    return (
      <View style={styles.header}>
        <Text
          style={[styles.headerText, { color: theme.textMuted }]}
          accessibilityRole='header'
          accessibilityLabel={`${item.title}, ${item.count}`}
        >
          {item.title} {item.count}
        </Text>
        {item.hasMore && (
          <Pressable
            testID={`search-see-all-${item.kind}`}
            accessibilityRole='button'
            accessibilityLabel={`See all ${item.title.toLowerCase()}`}
            hitSlop={12}
            onPress={() => {
              props.onSeeAll(item.kind)
            }}
          >
            <Text style={{ color: theme.accent, fontWeight: '600' }}>See all</Text>
          </Pressable>
        )}
      </View>
    )
  }

  // Rows are cached by their item, so what else they draw from must redraw them when it changes
  const rowData = useMemo(
    () => ({ words, theme, nameOf, labelsByRoom, savedByMessage, taskSummaries, now }),
    [words, theme, nameOf, labelsByRoom, savedByMessage, taskSummaries, now],
  )

  return (
    <LegendList
      style={styles.list}
      data={items}
      keyExtractor={(item) => item.key}
      extraData={rowData}
      estimatedItemSize={72}
      recycleItems={false}
      keyboardDismissMode='on-drag'
      // A tap on a result acts at once, rather than only putting the keyboard away
      keyboardShouldPersistTaps='handled'
      contentContainerStyle={{ paddingBottom: insets.bottom + 16 }}
      ListFooterComponent={props.footer}
      renderItem={({ item }) => renderItem(item)}
      onEndReached={props.onEndReached}
    />
  )
}

export default SearchResultList

const PHOTO_GAP = 2

const styles = StyleSheet.create({
  list: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 6,
  },
  headerText: { fontSize: 13, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 16, minHeight: 58 },
  tall: { minHeight: 76 },
  body: {
    flex: 1,
    minWidth: 0,
    alignSelf: 'stretch',
    justifyContent: 'center',
    gap: 2,
    paddingVertical: 9,
    paddingRight: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  line: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  grow: { flex: 1 },
  title: { fontSize: 16, fontWeight: '500' },
  meta: { fontSize: 13 },
  text: { fontSize: 14, lineHeight: 19 },
  task: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  fileIcon: { width: 40, height: 40, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  photos: { flexDirection: 'row', gap: PHOTO_GAP, paddingBottom: PHOTO_GAP },
  photo: { flex: 1, aspectRatio: 1 },
})
