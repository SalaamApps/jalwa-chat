import parseJsonColumn from '@jalwa/client/parseJsonColumn'
import type { RoomListRow } from '@jalwa/client/queries/selectRoomList'
import useActor from '@jalwa/hooks/useActor'
import useCallAt from '@jalwa/hooks/useCallAt'
import useLabels from '@jalwa/hooks/useLabels'
import usePeopleNames from '@jalwa/hooks/usePeopleNames'
import usePreferences from '@jalwa/hooks/usePreferences'
import useRoomGrouping from '@jalwa/hooks/useRoomGrouping'
import useRoomList from '@jalwa/hooks/useRoomList'
import useSupportInbox from '@jalwa/hooks/useSupportInbox'
import useWriteRejections from '@jalwa/hooks/useWriteRejections'
import can from '@jalwa/shared/permissions/can'
import { RoomKind } from '@jalwa/shared/rooms'
import { LegendList } from '@legendapp/list/react-native'
import { useRouter } from 'expo-router'
import { memo, useCallback, useMemo, useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'

import RoomActionsSheet from './RoomActionsSheet.tsx'
import RoomBanners from './RoomBanners.tsx'
import RoomFilters from './RoomFilters.tsx'
import { isMutedAt } from '@jalwa/client/mutes'
import nextRoomListChangeOf from '@jalwa/client/nextRoomListChangeOf'
import isTaskDueSoon from '@jalwa/client/taskDueSoon'
import RoomRow, { previewTextOf } from './RoomRow.tsx'
import roomListItemsOf, { hasUnread, type RoomFilter } from '@jalwa/client/roomListItemsOf'
import SupportRow from './SupportRow.tsx'
import useRoomActions from './useRoomActions.ts'
import useAction from '../api/useAction.ts'
import { useSession } from '../auth/SessionContext.tsx'
import Button from '../components/Button.tsx'
import ErrorText from '../components/ErrorText.tsx'
import Icon from '../components/Icon.tsx'
import { SwipeListProvider, useListScrollEnabled, useSwipeList } from '../components/SwipeListContext.tsx'
import SwipeRow, { type SwipeAction } from '../components/SwipeRow.tsx'
import { useOpenRoom, useSelectedRoomId } from '../shell/SplitView.tsx'
import notSentOf from '@jalwa/client/notSentOf'
import useTheme from '../theme/useTheme.ts'
import { useTypingUserIds } from '../typing/TypingContext.tsx'
import { useWorkspace } from '../workspace/WorkspaceContext.tsx'

const HOUR_MS = 60 * 60 * 1000
// A swipe mutes for the length of a school day; the long-press sheet has the other lengths
const SWIPE_MUTE_MS = 8 * HOUR_MS

type Item =
  | ReturnType<typeof roomListItemsOf<RoomListRow>>['items'][number]
  | { type: 'inbox'; key: string; conversation: ReturnType<typeof useSupportInbox>['data'][number] }

type RowProps = {
  room: RoomListRow
  userId: string
  nameOf: (userId: string) => string
  labelsById: Map<string, { id: string; name: string; color: string | null }>
  now: Date
  actions: ReturnType<typeof useRoomActions>
  typing: string | null
  isNotSent: boolean
  onShowActions: (room: RoomListRow) => void
}

// Memoised, so locking the scroll during a swipe, which re-renders the list, leaves the rows alone
const SwipeableRoom = memo(
  ({ room, userId, nameOf, labelsById, now, actions, typing, isNotSent, onShowActions }: RowProps) => {
    const theme = useTheme()
    const openRoom = useOpenRoom()
    const isSelected = useSelectedRoomId() === room.room_id
    const isUnread = hasUnread(room)
    const isMuted = isMutedAt(room, now)
    const labels = parseJsonColumn<string[]>(room.label_ids, []).flatMap((labelId) => labelsById.get(labelId) ?? [])

    const leftActions: SwipeAction[] = [
      {
        key: 'read',
        label: isUnread ? 'Read' : 'Unread',
        icon: isUnread ? 'mail-open-outline' : 'mail-unread-outline',
        color: theme.accent,
        onPress: () => {
          if (isUnread) actions.markRead(room)
          else actions.markUnread(room)
        },
      },
      {
        key: 'pin',
        label: room.pinned ? 'Unpin' : 'Pin',
        icon: 'pin',
        color: '#868e96',
        onPress: () => {
          actions.setPinned(room, !room.pinned)
        },
      },
    ]
    const rightActions: SwipeAction[] = [
      {
        key: 'mute',
        label: isMuted ? 'Unmute' : 'Mute',
        icon: isMuted ? 'notifications' : 'notifications-off',
        color: '#f08c00',
        onPress: () => {
          actions.muteUntil(room, isMuted ? null : new Date(Date.now() + SWIPE_MUTE_MS).toISOString())
        },
      },
      {
        key: 'hide',
        label: room.hidden ? 'Show' : 'Hide',
        icon: 'eye-off',
        color: '#495057',
        onPress: () => {
          actions.setHidden(room, !room.hidden)
        },
      },
    ]

    let unreadText = isUnread ? ', unread' : ''
    if (room.unread > 0) unreadText = `, ${room.unread} unread${room.mentioned ? ', mentions you' : ''}`
    else if (room.mentioned) unreadText = ', mentions you'
    const isTaskDue = isTaskDueSoon(room.waiting_task_due_at, now)
    let taskText = ''
    if (room.waiting_tasks > 0) taskText = isTaskDue ? ', task due soon' : ', task to do'
    return (
      <SwipeRow
        testID={`room-${room.name}`}
        accessibilityLabel={`${room.name}${unreadText}${taskText}${isMuted ? ', muted' : ''}. ${previewTextOf({ room, userId, nameOf, typing, isNotSent })}`}
        background={isSelected ? `${theme.accent}1f` : theme.background}
        leftActions={leftActions}
        rightActions={rightActions}
        onPress={() => {
          openRoom(room.room_id)
        }}
        onLongPress={() => {
          onShowActions(room)
        }}
      >
        <RoomRow
          room={room}
          userId={userId}
          nameOf={nameOf}
          labels={labels}
          now={now}
          typing={typing}
          isNotSent={isNotSent}
        />
      </SwipeRow>
    )
  },
)
SwipeableRoom.displayName = 'SwipeableRoom'

const RoomListContent = () => {
  const theme = useTheme()
  const router = useRouter()
  const { session, request } = useSession()
  const { workspace } = useWorkspace()
  const openRoom = useOpenRoom()
  const swipeList = useSwipeList()
  const scrollEnabled = useListScrollEnabled()
  const support = useAction()
  const actions = useRoomActions()
  const userId = session?.userId ?? ''
  const typingUserIds = useTypingUserIds()
  const { rejections } = useWriteRejections()
  const notSentRoomIds = useMemo(() => new Set(notSentOf(rejections).map((message) => message.roomId)), [rejections])
  const typingIn = (roomId: string) => {
    const typing = typingUserIds(roomId).filter((typingId) => typingId !== userId)
    if (typing.length === 0) return null
    const names = typing.map((typingId) => nameOf(typingId).split(' ')[0]).join(', ')
    return `${names} ${typing.length === 1 ? 'is' : 'are'} typing…`
  }

  const actor = useActor(userId)
  const rooms = useRoomList({ userId, workspaceId: workspace.id })
  const inbox = useSupportInbox({ userId, workspaceId: workspace.id })
  const { nameOf } = usePeopleNames(workspace.id)
  const { roomLabels } = useLabels({ organisationId: workspace.organisationId, workspaceId: workspace.id })
  const { chipLabelIds, roomSort } = usePreferences()
  const groupLabels = useRoomGrouping({ userId, organisationId: workspace.organisationId, workspaceId: workspace.id })

  const [filter, setFilter] = useState<RoomFilter>('all')
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set())
  const [showHidden, setShowHidden] = useState(false)
  const [actionsFor, setActionsFor] = useState<RoomListRow | null>(null)

  // Grey counts turn back to the accent when a mute runs out, and a task's flag turns red two hours before it's due,
  // without waiting for the rows to change
  const [now, setNow] = useState(() => new Date())
  const nextChange = useMemo(() => nextRoomListChangeOf(rooms.data, now), [rooms.data, now])
  useCallAt(
    nextChange,
    useCallback(() => {
      setNow(new Date())
    }, []),
  )

  const labelsById = useMemo(() => new Map(roomLabels.map((label) => [label.id, label])), [roomLabels])
  const chipLabels = chipLabelIds.flatMap((labelId) => labelsById.get(labelId) ?? [])
  // A label chip the person kept stays only while the label does
  const shownFilter = filter.startsWith('label:') && !labelsById.has(filter.slice('label:'.length)) ? 'all' : filter
  const { items: roomItems, counts } = roomListItemsOf(rooms.data, {
    filter: shownFilter,
    groupLabels,
    collapsed,
    showHidden,
    sort: roomSort,
  })
  const isSectioned = shownFilter === 'all'
  const hasSupportRoom = rooms.data.some((room) => room.kind === RoomKind.support)
  // Off when the workspace turned Message the admins off
  const canMessageAdmins = can(actor, 'support.open', {
    type: 'workspace',
    organisationId: workspace.organisationId,
    workspaceId: workspace.id,
  })
  const items: Item[] = [
    ...roomItems,
    ...(isSectioned && inbox.data.length > 0
      ? [
          {
            type: 'header' as const,
            key: 'header-inbox',
            title: 'Support inbox',
            groupKey: 'inbox',
            unread: inbox.data.filter((conversation) => conversation.unread > 0).length,
            isCollapsed: collapsed.has('inbox'),
          },
          ...(collapsed.has('inbox')
            ? []
            : inbox.data.map((conversation) => ({
                type: 'inbox' as const,
                key: `inbox:${conversation.room_id}`,
                conversation,
              }))),
        ]
      : []),
  ]

  const rowData = useMemo(
    () => ({ now, nameOf, labelsById, typingUserIds, notSentRoomIds, actions }),
    [now, nameOf, labelsById, typingUserIds, notSentRoomIds, actions],
  )

  const handleToggleSection = (key: string) => {
    setCollapsed((current) => {
      const next = new Set(current)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  const handleMessageAdmins = () =>
    support.run(async () => {
      const { room } = await request<{ room: { id: string } }>(`/workspaces/${workspace.id}/support`, {
        method: 'POST',
      })
      openRoom(room.id)
    })

  const footer = isSectioned && (
    <View style={styles.footer}>
      {counts.hidden > 0 && (
        <Pressable
          testID='rooms-show-hidden'
          accessibilityRole='button'
          hitSlop={8}
          onPress={() => {
            setShowHidden((shown) => !shown)
          }}
        >
          <Text style={[styles.footerText, { color: theme.accent }]}>
            {showHidden ? 'Leave hidden rooms out' : `Show ${counts.hidden} hidden`}
          </Text>
        </Pressable>
      )}
      {!hasSupportRoom && canMessageAdmins && (
        <Pressable
          testID='rooms-message-admins'
          accessibilityRole='button'
          hitSlop={8}
          disabled={support.busy}
          onPress={() => void handleMessageAdmins()}
        >
          <Text style={[styles.footerText, { color: theme.accent }]}>Message the admins</Text>
        </Pressable>
      )}
      <ErrorText message={support.error} />
    </View>
  )

  // Whoever may make rooms is shown where to start
  const canCreateRoom = can(actor, 'room.create', {
    type: 'workspace',
    organisationId: workspace.organisationId,
    workspaceId: workspace.id,
  })
  const empty = !rooms.isLoading && (
    <View style={styles.empty}>
      <Text style={[styles.emptyText, { color: theme.textMuted }]}>
        {isSectioned ? 'No rooms here yet.' : 'No rooms match.'}
      </Text>
      {isSectioned && canCreateRoom && (
        <Button
          testID='rooms-new-room'
          label='New room'
          onPress={() => {
            router.push('/manage/new-room')
          }}
        />
      )}
    </View>
  )

  return (
    <View style={styles.list}>
      <LegendList
        data={items}
        keyExtractor={(item) => item.key}
        // Rows keep their own swipe state; a recycled row would show another room half open
        recycleItems={false}
        // Rows are cached by their item, so what else they draw from must redraw them when it changes
        extraData={rowData}
        estimatedItemSize={76}
        scrollEnabled={scrollEnabled}
        ListHeaderComponent={
          <View>
            <RoomBanners />
            <RoomFilters
              filter={shownFilter}
              unread={counts.unread}
              mentions={counts.mentions}
              labels={chipLabels}
              onChange={setFilter}
            />
          </View>
        }
        ListFooterComponent={footer || null}
        ListEmptyComponent={empty || null}
        renderItem={({ item }) => {
          if (item.type === 'header') {
            return (
              <Pressable
                testID={`rooms-section-${item.groupKey}`}
                style={styles.section}
                accessibilityRole='button'
                accessibilityState={{ expanded: !item.isCollapsed }}
                accessibilityLabel={`${item.title}${item.unread > 0 ? `, ${item.unread} unread` : ''}`}
                onPress={() => {
                  handleToggleSection(item.groupKey)
                }}
              >
                <Icon name={item.isCollapsed ? 'chevron-forward' : 'chevron-down'} size={14} color={theme.textMuted} />
                <Text style={[styles.sectionTitle, { color: theme.textMuted }]}>{item.title}</Text>
                {item.isCollapsed && item.unread > 0 && (
                  <Text style={[styles.sectionCount, { color: theme.accent }]}>{item.unread}</Text>
                )}
              </Pressable>
            )
          }
          if (item.type === 'inbox') {
            return <SupportRow conversation={item.conversation} nameOf={nameOf} />
          }
          return (
            <SwipeableRoom
              room={item.room}
              userId={userId}
              nameOf={nameOf}
              labelsById={labelsById}
              now={now}
              actions={actions}
              typing={typingIn(item.room.room_id)}
              isNotSent={notSentRoomIds.has(item.room.room_id)}
              onShowActions={setActionsFor}
            />
          )
        }}
        {...swipeList?.listHandlers}
      />
      <RoomActionsSheet
        room={actionsFor && (rooms.data.find((room) => room.room_id === actionsFor.room_id) ?? null)}
        onClose={() => {
          setActionsFor(null)
        }}
      />
    </View>
  )
}

/**
 * The open workspace's rooms, as in WhatsApp: banners, filter chips, then the rooms in sections that fold. Swipe a room
 * for read, pin, mute and hide; long-press it for everything else.
 */
const RoomList = () => (
  <SwipeListProvider>
    <RoomListContent />
  </SwipeListProvider>
)

export default RoomList

const styles = StyleSheet.create({
  list: { flex: 1 },
  section: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 6,
  },
  sectionTitle: { fontSize: 13, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.6 },
  sectionCount: { fontSize: 13, fontWeight: '700' },
  footer: { alignItems: 'center', gap: 16, padding: 24 },
  footerText: { fontSize: 15, fontWeight: '500' },
  empty: { gap: 16, padding: 32 },
  emptyText: { textAlign: 'center', fontSize: 15 },
})
