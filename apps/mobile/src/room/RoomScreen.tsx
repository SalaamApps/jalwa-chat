import messagePreviewOf from '@jalwa/client/messagePreviewOf'
import parseJsonColumn from '@jalwa/client/parseJsonColumn'
import type { MessageRow } from '@jalwa/client/queries/selectRoomMessages'
import setReaction from '@jalwa/client/writes/setReaction'
import useActor from '@jalwa/hooks/useActor'
import useClientDatabase from '@jalwa/hooks/useClientDatabase'
import useLabels from '@jalwa/hooks/useLabels'
import useMarkRead from '@jalwa/hooks/useMarkRead'
import usePeopleNames from '@jalwa/hooks/usePeopleNames'
import useReadCursor from '@jalwa/hooks/useReadCursor'
import useReadReceipts from '@jalwa/hooks/useReadReceipts'
import useRoomAndMembers from '@jalwa/hooks/useRoomAndMembers'
import useRoomExtras from '@jalwa/hooks/useRoomExtras'
import useRoomMessages from '@jalwa/hooks/useRoomMessages'
import { findMentions } from '@jalwa/shared/mentions'
import { RoomEventType } from '@jalwa/shared/messages'
import can from '@jalwa/shared/permissions/can'
import { RoomPostPermission } from '@jalwa/shared/rooms'
import { LegendList, type LegendListRef } from '@legendapp/list/react-native'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import MessageBubble from './MessageBubble.tsx'
import ReactionsSheet from './ReactionsSheet.tsx'
import RoomHeader from './RoomHeader.tsx'
import tickOf from './tickOf.ts'
import timelineOf from './timelineOf.ts'
import { useSession } from '../auth/SessionContext.tsx'
import colorOfPerson from '../components/colorOfPerson.ts'
import Icon from '../components/Icon.tsx'
import useTheme from '../theme/useTheme.ts'
import { useWorkspace } from '../workspace/WorkspaceContext.tsx'

type Props = {
  roomId: string
  // Shown on a phone, where the room is its own screen; beside the list there is nothing to go back to
  onBack?: () => void
}

const PAGE_SIZE = 50
// How long a message jumped to stays outlined
const HIGHLIGHT_MS = 1500

const newestSeqOf = (messages: MessageRow[]) => Math.max(0, ...messages.map((message) => message.seq ?? 0))

const Room = ({ roomId, onBack, readSeqAtOpen }: Props & { readSeqAtOpen: number }) => {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const db = useClientDatabase()
  const { session, request } = useSession()
  const { workspace } = useWorkspace()
  const userId = session?.userId ?? ''
  const actor = useActor(userId)
  const listRef = useRef<LegendListRef>(null)
  const [highlightedId, setHighlightedId] = useState<string | null>(null)
  const [pinIndex, setPinIndex] = useState(0)
  const [mentionIndex, setMentionIndex] = useState(0)
  const [reactionsOf, setReactionsOf] = useState<string | null>(null)

  const {
    room,
    supportUserId,
    members,
    isLoading: isLoadingRoom,
  } = useRoomAndMembers({
    roomId,
    organisationId: workspace.organisationId,
  })
  const { messages, events, hasOlder, loadOlder, isLoading } = useRoomMessages(roomId, { pageSize: PAGE_SIZE })
  const extras = useRoomExtras({ roomId, workspaceId: workspace.id, userId })
  const { nameOf } = usePeopleNames(workspace.id)
  const { peopleLabels } = useLabels({ organisationId: workspace.organisationId, workspaceId: workspace.id })
  const { receipts } = useReadReceipts(roomId)
  useMarkRead({ userId, roomId, threadId: null, newestSeq: newestSeqOf(messages) })

  // An admin whose devices don't hold every room brings this one onto them while they read it
  const isJoined = room ? Boolean(room.joined) : undefined
  useEffect(() => {
    if (isJoined === false) void request(`/rooms/${roomId}/open`, { method: 'POST' }).catch(() => undefined)
  }, [isJoined, roomId, request])

  const labelsById = useMemo(() => new Map(peopleLabels.map((label) => [label.id, label])), [peopleLabels])
  const membersById = useMemo(() => new Map(members.map((member) => [member.user_id, member])), [members])
  const messagesById = useMemo(() => new Map(messages.map((message) => [message.id, message])), [messages])
  const timeline = useMemo(
    () => timelineOf(messages, events, { userId, readSeq: readSeqAtOpen, now: new Date() }),
    [messages, events, userId, readSeqAtOpen],
  )
  // Unread messages that mention the person, everyone, or are important, for the jump chip
  const unreadMentions = useMemo(
    () =>
      messages.filter((message) => {
        if (message.seq === null || message.seq <= readSeqAtOpen || message.author_user_id === userId) return false
        const mentions = findMentions(message.content)
        return mentions.userIds.includes(userId) || mentions.all || mentions.important
      }),
    [messages, readSeqAtOpen, userId],
  )

  // Opens at the "New messages" line, or at the newest message. The list reads it only when it first draws
  const unreadIndex = timeline.findIndex((item) => item.type === 'unread')
  const initialIndex = unreadIndex >= 0 ? unreadIndex : Math.max(0, timeline.length - 1)

  useEffect(() => {
    if (!highlightedId) return
    const timer = setTimeout(() => {
      setHighlightedId(null)
    }, HIGHLIGHT_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [highlightedId])

  // A message to go to: one older than the pages shown brings in pages until it is among them
  const [jumpingTo, setJumpingTo] = useState<string | null>(null)
  const lengthAtLoad = useRef<number | null>(null)
  useEffect(() => {
    if (!jumpingTo) return
    const index = timeline.findIndex((item) => item.type === 'message' && item.message.id === jumpingTo)
    if (index >= 0) {
      void listRef.current?.scrollToIndex({ index, animated: true, viewPosition: 0.5 })
      setHighlightedId(jumpingTo)
      setJumpingTo(null)
      return
    }
    // hasOlder is false while a page loads, so wait for the messages to change before giving up
    if (lengthAtLoad.current === messages.length) return
    if (!hasOlder) {
      setJumpingTo(null)
      return
    }
    lengthAtLoad.current = messages.length
    loadOlder()
  }, [jumpingTo, timeline, messages.length, hasOlder, loadOlder])

  const jumpTo = (messageId: string) => {
    lengthAtLoad.current = null
    setJumpingTo(messageId)
  }

  const rowData = useMemo(
    () => ({ highlightedId, receipts, extras, nameOf, membersById, labelsById, actor }),
    [highlightedId, receipts, extras, nameOf, membersById, labelsById, actor],
  )

  if (!room) {
    return (
      <View style={[styles.screen, styles.center, { backgroundColor: theme.chatBackground }]}>
        {!isLoadingRoom && (
          <Text style={[styles.note, { color: theme.textMuted }]}>
            This room isn&apos;t on this phone. It may have been deleted, or you were taken out of it.
          </Text>
        )}
      </View>
    )
  }

  const target = {
    type: 'room',
    organisationId: room.organisation_id,
    workspaceId: room.workspace_id,
    roomId,
  } as const
  const canReact = can(actor, 'message.react', target)
  const name = supportUserId ? `${nameOf(supportUserId)} messaged the admins` : room.name
  const isBroadcast = room.post_permission === RoomPostPermission.admins
  let subtitle = members.length === 1 ? '1 member' : `${members.length} members`
  if (isBroadcast) subtitle = `Only admins post · ${subtitle}`
  const pinned = extras.pinned[pinIndex % Math.max(1, extras.pinned.length)]

  const handleReact = (messageId: string, emoji: string) => {
    if (!canReact) return
    const mine = extras.reactionsByMessage.get(messageId)?.find((reaction) => reaction.user_id === userId)
    setReaction(db, {
      messageId,
      roomId,
      workspaceId: workspace.id,
      userId,
      // Tapping your own reaction takes it away; another replaces yours
      emoji: mine?.emoji === emoji ? null : emoji,
    }).catch((error: unknown) => {
      console.error('[ROOM] Could not react', error)
    })
  }

  const notes = [
    room.auto_delete_hours !== null && `Messages here delete themselves after ${room.auto_delete_hours} hours.`,
    room.delete_at &&
      `This room is deleted on ${new Date(room.delete_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}.`,
  ].filter(Boolean)

  return (
    <View style={[styles.screen, { backgroundColor: theme.chatBackground }]}>
      <RoomHeader name={name} subtitle={subtitle} onBack={onBack} />
      {pinned && (
        <Pressable
          testID='room-pinned-bar'
          accessibilityRole='button'
          accessibilityLabel={`Pinned message ${(pinIndex % extras.pinned.length) + 1} of ${extras.pinned.length}. Go to it`}
          style={[styles.pinned, { backgroundColor: theme.background, borderBottomColor: theme.line }]}
          onPress={() => {
            jumpTo(pinned.id)
            setPinIndex((index) => index + 1)
          }}
        >
          <Icon name='pin' size={16} color={theme.accent} />
          <View style={styles.pinnedText}>
            <Text style={[styles.pinnedTitle, { color: theme.accent }]}>
              Pinned
              {extras.pinned.length > 1 ? ` ${(pinIndex % extras.pinned.length) + 1} of ${extras.pinned.length}` : ''}
            </Text>
            <Text style={{ color: theme.text }} numberOfLines={1}>
              {messagePreviewOf(
                {
                  content: pinned.content,
                  attachmentKind: null,
                  attachmentCount: 0,
                  attachmentName: null,
                  attachmentDurationMs: null,
                  pollQuestion: null,
                  hasTask: false,
                },
                nameOf,
              ) || 'A message'}
            </Text>
          </View>
        </Pressable>
      )}
      {!isLoading && (
        <LegendList
          ref={listRef}
          style={styles.list}
          data={timeline}
          keyExtractor={(item) => item.key}
          estimatedItemSize={64}
          initialScrollIndex={initialIndex}
          alignItemsAtEnd
          maintainScrollAtEnd
          maintainVisibleContentPosition
          recycleItems={false}
          // Rows are cached by their item, so what else they draw from must redraw them when it changes
          extraData={rowData}
          onStartReached={hasOlder ? loadOlder : undefined}
          ListHeaderComponent={
            <View style={styles.notes}>
              {notes.map((note) => (
                <Text key={String(note)} style={[styles.note, { color: theme.textMuted }]}>
                  {note}
                </Text>
              ))}
              {!hasOlder && timeline.length === 0 && (
                <Text style={[styles.note, { color: theme.textMuted }]}>No messages yet.</Text>
              )}
            </View>
          }
          ListFooterComponent={<View style={{ height: 12 }} />}
          renderItem={({ item }) => {
            if (item.type === 'day') {
              return (
                <View style={styles.dayRow} accessibilityRole='header'>
                  <Text style={[styles.day, { color: theme.textMuted, backgroundColor: theme.background }]}>
                    {item.label}
                  </Text>
                </View>
              )
            }
            if (item.type === 'unread') {
              return (
                <View testID='room-new-messages' style={styles.unreadRow} accessible accessibilityRole='header'>
                  <View style={[styles.unreadLine, { backgroundColor: theme.accent }]} />
                  <Text style={[styles.unreadText, { color: theme.accent }]}>New messages</Text>
                  <View style={[styles.unreadLine, { backgroundColor: theme.accent }]} />
                </View>
              )
            }
            if (item.type === 'event') {
              const joined = item.event.type === RoomEventType.memberJoined
              return (
                <Text style={[styles.event, { color: theme.textMuted }]}>
                  {nameOf(item.event.user_id)} {joined ? 'joined' : 'left'}
                </Text>
              )
            }

            const { message } = item
            const authorId = message.author_user_id
            const member = membersById.get(authorId)
            const repliedTo = message.reply_to_message_id ? messagesById.get(message.reply_to_message_id) : undefined
            const forward = extras.forwardsByMessage.get(message.id)
            const reactionRows = extras.reactionsByMessage.get(message.id) ?? []
            const byEmoji = new Map<string, { emoji: string; count: number; isMine: boolean }>()
            for (const reaction of reactionRows) {
              const entry = byEmoji.get(reaction.emoji) ?? { emoji: reaction.emoji, count: 0, isMine: false }
              byEmoji.set(reaction.emoji, {
                ...entry,
                count: entry.count + 1,
                isMine: entry.isMine || reaction.user_id === userId,
              })
            }
            const isMine = authorId === userId

            return (
              <MessageBubble
                message={message}
                isMine={isMine}
                isFirstInRun={item.isFirstInRun}
                isLastInRun={item.isLastInRun}
                author={{
                  name: nameOf(authorId),
                  color: colorOfPerson(authorId),
                  labels: parseJsonColumn<string[]>(member?.label_ids ?? null, []).flatMap(
                    (labelId) => labelsById.get(labelId) ?? [],
                  ),
                }}
                repliedTo={
                  repliedTo
                    ? {
                        authorName: nameOf(repliedTo.author_user_id),
                        authorColor: colorOfPerson(repliedTo.author_user_id),
                        text: repliedTo.deleted_at
                          ? 'This message was deleted'
                          : messagePreviewOf(
                              {
                                content: repliedTo.content,
                                attachmentKind: null,
                                attachmentCount: 0,
                                attachmentName: null,
                                attachmentDurationMs: null,
                                pollQuestion: null,
                                hasTask: false,
                              },
                              nameOf,
                            ),
                      }
                    : null
                }
                forwardedFrom={forward ? (forward.original_author_name ?? 'someone') : null}
                attachments={extras.attachmentsByMessage.get(message.id) ?? []}
                pollQuestion={extras.pollsByMessage.get(message.id)?.question ?? null}
                hasTask={extras.tasksByMessage.has(message.id)}
                reactions={[...byEmoji.values()]}
                threadReplies={(extras.threadCountsByRoot.get(message.id) ?? [])
                  .filter((row) => row.thread_user_id === null)
                  .reduce((sum, row) => sum + row.replies, 0)}
                tick={isMine ? tickOf(message.seq, { userId, receipts }) : null}
                isAuthorHidden={extras.hiddenUserIds.has(authorId)}
                isHighlighted={highlightedId === message.id}
                canReact={canReact}
                nameOf={nameOf}
                onPressQuote={() => {
                  if (repliedTo) jumpTo(repliedTo.id)
                }}
                onReact={(emoji) => {
                  handleReact(message.id, emoji)
                }}
                onShowReactions={() => {
                  setReactionsOf(message.id)
                }}
              />
            )
          }}
        />
      )}
      {isLoading && <View style={styles.list} />}
      {unreadMentions.length > 0 && (
        <View style={styles.chips}>
          <Pressable
            testID='room-jump-mentions'
            accessibilityRole='button'
            style={[styles.chip, { backgroundColor: theme.surfaceRaised, borderColor: theme.line }]}
            onPress={() => {
              const next = unreadMentions[mentionIndex % unreadMentions.length]
              if (next) jumpTo(next.id)
              setMentionIndex((index) => index + 1)
            }}
          >
            <Icon name='at' size={16} color={theme.accent} />
            <Text style={[styles.chipText, { color: theme.text }]}>
              {unreadMentions.length === 1 ? '1 mention' : `${unreadMentions.length} mentions`}
            </Text>
          </Pressable>
        </View>
      )}
      <View style={{ height: insets.bottom }} />
      <ReactionsSheet
        reactions={reactionsOf ? (extras.reactionsByMessage.get(reactionsOf) ?? []) : []}
        nameOf={nameOf}
        visible={reactionsOf !== null}
        onClose={() => {
          setReactionsOf(null)
        }}
      />
    </View>
  )
}

/**
 * A room, for reading: its header and pinned messages, then its messages and events, opening at the first one the
 * person hasn't read. Reading marks it read.
 */
const RoomScreen = ({ roomId, onBack }: Props) => {
  const theme = useTheme()
  const { session } = useSession()
  const { readSeq, isLoading } = useReadCursor({ userId: session?.userId ?? '', roomId, threadId: null })
  // Where the person had read to when the room opened, kept while reading moves the cursor on
  const [readSeqAtOpen, setReadSeqAtOpen] = useState<number | null>(null)
  if (readSeqAtOpen === null && !isLoading) setReadSeqAtOpen(readSeq)

  if (readSeqAtOpen === null) return <View style={[styles.screen, { backgroundColor: theme.chatBackground }]} />
  return <Room roomId={roomId} onBack={onBack} readSeqAtOpen={readSeqAtOpen} />
}

export default RoomScreen

const styles = StyleSheet.create({
  screen: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center', padding: 32 },
  list: { flex: 1 },
  pinned: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  pinnedText: { flex: 1, minWidth: 0 },
  pinnedTitle: { fontSize: 12, fontWeight: '600' },
  notes: { paddingHorizontal: 24, paddingTop: 12, gap: 6 },
  note: { fontSize: 13, textAlign: 'center' },
  dayRow: { alignItems: 'center', marginVertical: 10 },
  day: {
    fontSize: 12,
    fontWeight: '600',
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 10,
    overflow: 'hidden',
  },
  unreadRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, marginVertical: 10 },
  unreadLine: { flex: 1, height: StyleSheet.hairlineWidth * 2 },
  unreadText: { fontSize: 12, fontWeight: '700' },
  event: { fontSize: 12, textAlign: 'center', marginVertical: 6 },
  chips: { flexDirection: 'row', gap: 8, paddingHorizontal: 12, paddingVertical: 8 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  chipText: { fontSize: 14, fontWeight: '500' },
})
