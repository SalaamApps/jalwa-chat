import { type CalendarEvent, eventWhenOf } from '@jalwa/client/calendarEvents'
import deletedLineOf from '@jalwa/client/deletedLineOf'
import durationOf from '@jalwa/client/durationOf'
import { toEditableText } from '@jalwa/client/mentionText'
import messagePreviewOf from '@jalwa/client/messagePreviewOf'
import parseJsonColumn from '@jalwa/client/parseJsonColumn'
import type { AttachmentRow } from '@jalwa/client/queries/selectRoomAttachments'
import type { MessageRow } from '@jalwa/client/queries/selectRoomMessages'
import dismissWriteRejection from '@jalwa/client/writes/dismissWriteRejection'
import postMessage from '@jalwa/client/writes/postMessage'
import saveDraft from '@jalwa/client/writes/saveDraft'
import { FORWARD_MESSAGES_MAX } from '@jalwa/shared/limits'
import { messageLinkOf } from '@jalwa/shared/appLinks'
import { File } from 'expo-file-system'
import acknowledgeMessage from '@jalwa/client/writes/acknowledgeMessage'
import acknowledgementsOf from '@jalwa/client/acknowledgementsOf'
import deleteMessage from '@jalwa/client/writes/deleteMessage'
import saveMessage from '@jalwa/client/writes/saveMessage'
import setHidden from '@jalwa/client/writes/setHidden'
import setPinned from '@jalwa/client/writes/setPinned'
import setReaction from '@jalwa/client/writes/setReaction'
import unsaveMessage from '@jalwa/client/writes/unsaveMessage'
import updateRoomPreference from '@jalwa/client/writes/updateRoomPreference'
import useActor from '@jalwa/hooks/useActor'
import useClientDatabase from '@jalwa/hooks/useClientDatabase'
import useDraft from '@jalwa/hooks/useDraft'
import useLabels from '@jalwa/hooks/useLabels'
import useMarkRead from '@jalwa/hooks/useMarkRead'
import useMentionablePeople from '@jalwa/hooks/useMentionablePeople'
import usePeopleNames from '@jalwa/hooks/usePeopleNames'
import useReadSeqAtOpen from '@jalwa/hooks/useReadSeqAtOpen'
import useReadReceipts from '@jalwa/hooks/useReadReceipts'
import useRoomAndMembers from '@jalwa/hooks/useRoomAndMembers'
import useRoomExtras from '@jalwa/hooks/useRoomExtras'
import useRoomMessages from '@jalwa/hooks/useRoomMessages'
import useWriteRejections from '@jalwa/hooks/useWriteRejections'
import { stripFormatting } from '@jalwa/shared/formatting'
import { findMentions } from '@jalwa/shared/mentions'
import { AttachmentKind, RoomEventType } from '@jalwa/shared/messages'
import can from '@jalwa/shared/permissions/can'
import { RoomRole } from '@jalwa/shared/roles'
import { RoomKind, RoomPostPermission } from '@jalwa/shared/rooms'
import { LegendList, type LegendListRef } from '@legendapp/list/react-native'
import * as Clipboard from 'expo-clipboard'
import { useFocusEffect, useIsFocused } from 'expo-router'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Alert, Keyboard, KeyboardAvoidingView, Pressable, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import Composer, { type Editing, type Quote } from './Composer.tsx'
import { draftKeyOf, type FilesDraft, quoteOf } from './composerDraft.ts'
import FocusOverlay from './FocusOverlay.tsx'
import ForwardSheet from './ForwardSheet.tsx'
import messageActionsOf, { type MessageActionId } from '@jalwa/client/messageActionsOf'
import MessageBubble, { type BubbleProps } from './MessageBubble.tsx'
import MessageGestures, { type BubbleRect } from './MessageGestures.tsx'
import AcknowledgeCard from './AcknowledgeCard.tsx'
import MessageInfoSheet from './MessageInfoSheet.tsx'
import EventCard from './EventCard.tsx'
import PollCard from './PollCard.tsx'
import notSentOf, { editsNotSavedOf } from '@jalwa/client/notSentOf'
import PersonSheet, { type Person } from './PersonSheet.tsx'
import PhoneSheet, { type PhoneNumber } from './PhoneSheet.tsx'
import PollVotesSheet from './PollVotesSheet.tsx'
import ReactionsSheet from './ReactionsSheet.tsx'
import ReportSheet from './ReportSheet.tsx'
import RoomHeader from './RoomHeader.tsx'
import SelectionBar from './SelectionBar.tsx'
import ThreadView from './ThreadView.tsx'
import tickOf, { NO_RECEIPTS, receiptSeqsOf } from '@jalwa/client/tickOf'
import timelineOf from '@jalwa/client/timelineOf'
import AttachmentSheet from '../attachments/AttachmentSheet.tsx'
import CameraScreen from '../attachments/CameraScreen.tsx'
import MediaViewer from '../attachments/MediaViewer.tsx'
import MessageAttachments, { isMedia, openFile } from '../attachments/MessageAttachments.tsx'
import type { PickedFile } from '../attachments/pickedFiles.ts'
import { LINK_URL } from '../links.ts'
import { clearShare, discardSharedFiles, usePendingShare } from '../share/pendingShare.ts'
import sendFiles from '../attachments/sendFiles.ts'
import SendFilesScreen from '../attachments/SendFilesScreen.tsx'
import { useSession } from '../auth/SessionContext.tsx'
import RoomDetails from '../roomDetails/RoomDetails.tsx'
import colorOfPerson from '@jalwa/client/colorOfPerson'
import DateTimeSheet from '../components/DateTimeSheet.tsx'
import Icon from '../components/Icon.tsx'
import useBackButton from '../components/useBackButton.ts'
import { afterSheetCloses } from '../components/Sheet.tsx'
import { EventSheet, PollSheet, TaskSheet } from '../tasks/ComposeSheets.tsx'
import TaskCard from '../tasks/TaskCard.tsx'
import TaskProgressSheet from '../tasks/TaskProgressSheet.tsx'
import TaskThreadBar from '../tasks/TaskThreadBar.tsx'
import type { AskedSearch, RoomPlace } from '../shell/SplitView.tsx'
import useIsWide from '../shell/useIsWide.ts'
import MiniPlayer from '../voice/MiniPlayer.tsx'
import RecordingBar from '../voice/RecordingBar.tsx'
import type { Recording } from '../voice/useVoiceRecorder.ts'
import { useVoicePlayerActions, type VoiceNote } from '../voice/VoicePlayerContext.tsx'
import voiceQueueOf from '@jalwa/client/voiceQueueOf'
import useKeyboardShown from '../components/useKeyboardShown.ts'
import { clearRoomOnScreen, setRoomOnScreen } from '../notifications/pushOpen.ts'
import useReminderTimes from '../saved/useReminderTimes.ts'
import useIsSyncCatchingUp from '../sync/useIsSyncCatchingUp.ts'
import useTheme from '../theme/useTheme.ts'
import { useTypingUserIds } from '../typing/TypingContext.tsx'
import { useWorkspace } from '../workspace/WorkspaceContext.tsx'

type Props = {
  roomId: string
  // Where to open, rather than at what the person hasn't read
  place?: RoomPlace
  // Shown on a phone, where the room is its own screen; beside the list there is nothing to go back to
  onBack?: () => void
  // Opens the search, such as on this room, beside the room or over it
  onSearch: (asked: AskedSearch) => void
}

const PAGE_SIZE = 50
// Keeping the send screen's caption in the draft waits for a pause in typing, as the composer's does
const PICKED_SAVE_MS = 400
// How long after a jump it scrolls again, once rows have found their heights
const SETTLE_SCROLL_MS = 350
// How long a message jumped to stays outlined
const HIGHLIGHT_MS = 1500
// How far above the newest message the Newest button shows. Keep in step with the web's RoomScreen
const SHOW_NEWEST_PX = 600

// One line of a message with no files, poll or task looked up, for a quote
const lineOf = (message: MessageRow, nameOf: (userId: string) => string) =>
  message.deleted_at
    ? 'This message was deleted'
    : messagePreviewOf(
        {
          content: message.content,
          attachmentKind: null,
          attachmentCount: 0,
          attachmentName: null,
          attachmentDurationMs: null,
          pollQuestion: null,
          hasTask: false,
        },
        nameOf,
      ) || 'A message'

const newestSeqOf = (messages: MessageRow[]) => Math.max(0, ...messages.map((message) => message.seq ?? 0))

const Room = ({ roomId, onBack, onSearch, place, readSeqAtOpen }: Props & { readSeqAtOpen: number }) => {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const db = useClientDatabase()
  const { session, request } = useSession()
  const { workspace } = useWorkspace()
  const userId = session?.userId ?? ''
  const actor = useActor(userId)
  const reminderTimes = useReminderTimes()
  const listRef = useRef<LegendListRef>(null)
  const [highlightedId, setHighlightedId] = useState<string | null>(null)
  const [pinIndex, setPinIndex] = useState(0)
  const [mentionIndex, setMentionIndex] = useState(0)
  const [reactionsOf, setReactionsOf] = useState<string | null>(null)
  const [phoneNumber, setPhoneNumber] = useState<PhoneNumber | null>(null)
  const [person, setPerson] = useState<Person | null>(null)
  // The poll, by its message, whose votes show
  const [votesOf, setVotesOf] = useState<string | null>(null)
  const [quote, setQuote] = useState<Quote | null>(null)
  // The quote when a recording is sent, which can be long after the recording started
  const quoteRef = useRef(quote)
  quoteRef.current = quote
  // The quote kept in the room's draft comes back once, when the draft is first read, and each change is kept
  const roomDraft = useDraft(roomId)
  const savedQuote = useRef<string | null | undefined>(undefined)
  if (savedQuote.current === undefined && roomDraft !== null) {
    savedQuote.current = roomDraft.quote
    const kept = quoteOf(roomDraft.quote)
    if (kept) setQuote(kept)
  }
  useEffect(() => {
    if (savedQuote.current === undefined) return
    const json = quote ? JSON.stringify(quote) : null
    if (json === savedQuote.current) return
    savedQuote.current = json
    saveDraft(db, { roomId, quote: json }).catch((error: unknown) => {
      console.warn('[ROOM] Could not keep the quote', error)
    })
  }, [quote, db, roomId])
  // The thread open over the room, if any
  const [thread, setThread] = useState<{ rootId: string; threadUserId: string | null } | null>(null)
  const [editing, setEditing] = useState<Editing | null>(null)
  // Opening a thread leaves quoting and editing in the room behind, as the thread's composer is its own
  // A task's private thread is one person's: threadUserId says whose
  const openThread = useCallback((rootId: string, threadUserId: string | null = null) => {
    setQuote(null)
    setEditing(null)
    setThread({ rootId, threadUserId })
  }, [])
  // The message whose task's progress is open
  const [progressOf, setProgressOf] = useState<string | null>(null)
  const [attaching, setAttaching] = useState<'menu' | 'camera' | 'poll' | 'task' | 'event' | null>(null)
  // The event its author is changing
  const [changingEvent, setChangingEvent] = useState<CalendarEvent | null>(null)
  // Which composer the photos and files go from: the room's, or the open thread's
  const [attachTo, setAttachTo] = useState<{ threadId: string | null; threadUserId: string | null }>({
    threadId: null,
    threadUserId: null,
  })
  // Photos, videos or files picked, on the send screen
  const [picked, setPicked] = useState<PickedFile[] | null>(null)
  const [pickedCaption, setPickedCaption] = useState('')
  const [pickedHd, setPickedHd] = useState(false)
  const pickedDraftKey = draftKeyOf(roomId, attachTo)
  // The send screen's photos, caption and HD wait in the draft until sent or closed, so they come back after the app
  // closes or the phone dies
  useEffect(() => {
    if (!picked) return
    const timer = setTimeout(() => {
      const files = JSON.stringify({ files: picked, caption: pickedCaption, isHd: pickedHd })
      saveDraft(db, { roomId: pickedDraftKey, files }).catch((error: unknown) => {
        console.warn('[ROOM] Could not keep the picked files', error)
      })
    }, PICKED_SAVE_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [picked, pickedCaption, pickedHd, pickedDraftKey, db])
  const handlePickedDraft = useCallback((caption: string, isHd: boolean) => {
    setPickedCaption(caption)
    setPickedHd(isHd)
  }, [])
  const closePicked = () => {
    if (picked) discardSharedFiles(picked)
    setPicked(null)
    setPickedCaption('')
    setPickedHd(false)
    saveDraft(db, { roomId: pickedDraftKey, files: null }).catch((error: unknown) => {
      console.warn('[ROOM] Could not clear the picked files', error)
    })
  }
  // Photos and files kept in a composer's draft go back on the send screen, less any no longer on the phone, such as
  // ones the system cleared from the cache
  const openFilesDraft = (threadId: string | null, threadUserId: string | null) => (draft: FilesDraft) => {
    const files = draft.files.filter((file) => !file.uri.startsWith('file://') || new File(file.uri).exists)
    if (files.length === 0) {
      saveDraft(db, { roomId: draftKeyOf(roomId, { threadId, threadUserId }), files: null }).catch(() => undefined)
      Alert.alert('Those photos and files are gone', 'They’re no longer on this phone. Pick them again to send them.')
      return
    }
    setAttachTo({ threadId, threadUserId })
    setPickedCaption(draft.caption)
    setPickedHd(draft.isHd)
    setPicked(files)
  }
  // A message's photos and videos open full screen, at one of them
  const [viewing, setViewing] = useState<{ messageId: string; index: number } | null>(null)
  // The room's details, over the room, which keeps its place beneath
  const [isDetailsShown, setDetailsShown] = useState(false)
  const closeDetails = useCallback(() => {
    setDetailsShown(false)
  }, [])
  // Back in the room at the message the thread was on, as the room's list draws again from where it opens
  const closeThread = useCallback(() => {
    if (thread) {
      hasScrolled.current = true
      setJumpingTo(thread.rootId)
    }
    setThread(null)
    setEditing(null)
  }, [thread])

  // The message held for its focus view, and where it was; no place for one opened by a screen reader
  const [focused, setFocused] = useState<{
    message: MessageRow
    rect: BubbleRect | null
    isFirstInRun: boolean
  } | null>(null)
  const [sheet, setSheet] = useState<{
    kind: 'forward' | 'report' | 'info' | 'remind' | 'task'
    message: MessageRow
  } | null>(null)
  // The messages picked to forward together, from Select in a message's menu; null while not picking
  const [selectedIds, setSelectedIds] = useState<string[] | null>(null)
  const [isForwardingSelected, setForwardingSelected] = useState(false)
  const stopSelecting = useCallback(() => {
    setSelectedIds(null)
  }, [])
  useBackButton(selectedIds ? stopSelecting : null)
  const typingUserIds = useTypingUserIds()
  const voicePlayer = useVoicePlayerActions()
  const isWide = useIsWide()
  // The keyboard covers the home indicator, so the space kept for it goes while the keyboard is up
  const isKeyboardShown = useKeyboardShown()
  const { rejections } = useWriteRejections()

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
  const mentionable = useMentionablePeople({
    workspaceId: workspace.id,
    members,
    isSupport: room?.kind === RoomKind.support,
  })
  const { peopleLabels } = useLabels({ organisationId: workspace.organisationId, workspaceId: workspace.id })
  const { receipts } = useReadReceipts(roomId)
  const receiptSeqs = useMemo(() => receiptSeqsOf(receipts, userId), [receipts, userId])
  // What comes while a search or another room is over this one isn't read yet, nor while sync is catching up, as
  // when the room opens from a notification
  const isFocused = useIsFocused()
  const isCatchingUp = useIsSyncCatchingUp()
  useMarkRead({ userId, roomId, threadId: null, newestSeq: isFocused && !isCatchingUp ? newestSeqOf(messages) : 0 })

  // Files shared from another app open on the send screen, with the text shared with them as the caption, in a room
  // opening or one already open; the composer takes text shared alone
  const share = usePendingShare(userId, roomId)
  useEffect(() => {
    if (!share || share.files.length === 0) return
    clearShare()
    setPickedCaption(share.text)
    setPicked(share.files)
  }, [share])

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
  // Until the reader scrolls, the room keeps to where it opens as messages arrive and rows find their heights, which
  // the list only estimates at first, such as right after signing in, while messages are still syncing
  // Opened at a message, the jump to it takes the opening's place
  const hasScrolled = useRef(Boolean(place))
  useEffect(() => {
    if (hasScrolled.current || isLoading) return
    const frame = requestAnimationFrame(() => {
      void listRef.current?.scrollToIndex({
        index: initialIndex,
        animated: false,
        viewPosition: unreadIndex >= 0 ? 0 : 1,
      })
    })
    return () => {
      cancelAnimationFrame(frame)
    }
  }, [initialIndex, unreadIndex, isLoading])

  // Sending takes the person to the bottom, where their message is, wherever they had scrolled to. Only a message
  // written since the room opened, so one still waiting from before doesn't move a room opened at a message
  const openedAt = useRef(new Date().toISOString())
  const newest = messages.at(-1)
  const scrolledToSent = useRef<string | null>(null)
  useEffect(() => {
    if (!newest || newest.author_user_id !== userId || newest.seq !== null) return
    if (newest.client_created_at < openedAt.current || scrolledToSent.current === newest.id) return
    scrolledToSent.current = newest.id
    hasScrolled.current = true
    const frame = requestAnimationFrame(() => {
      void listRef.current?.scrollToEnd({ animated: true })
    })
    return () => {
      cancelAnimationFrame(frame)
    }
  }, [newest, userId])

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
  // The jump's second scroll, called off if the reader scrolls first or leaves
  const settleScroll = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [isScrolledUp, setScrolledUp] = useState(false)
  useEffect(
    () => () => {
      if (settleScroll.current) clearTimeout(settleScroll.current)
    },
    [],
  )
  const lengthAtLoad = useRef<number | null>(null)
  useEffect(() => {
    if (!jumpingTo) return
    const index = timeline.findIndex((item) => item.type === 'message' && item.message.id === jumpingTo)
    if (index >= 0) {
      const scroll = () => void listRef.current?.scrollToIndex({ index, animated: true, viewPosition: 0.5 })
      // Once the list has drawn, and again once rows have found their heights, as a room just opened at a message
      // still has estimated ones, which leave the first scroll short
      requestAnimationFrame(scroll)
      settleScroll.current = setTimeout(scroll, SETTLE_SCROLL_MS)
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

  // Opened at a message: it goes there once the first page is in, and opens the thread it is in
  const isPlaceShown = useRef(false)
  useEffect(() => {
    if (!place || isLoading || isPlaceShown.current) return
    isPlaceShown.current = true
    if (place.threadRootId) openThread(place.threadRootId, place.threadUserId ?? null)
    hasScrolled.current = true
    lengthAtLoad.current = null
    setJumpingTo(place.threadRootId ?? place.messageId)
  }, [place, isLoading, openThread])

  const jumpTo = (messageId: string) => {
    hasScrolled.current = true
    lengthAtLoad.current = null
    setJumpingTo(messageId)
  }

  const rowData = useMemo(
    () => ({ highlightedId, receipts, extras, nameOf, membersById, labelsById, actor, selectedIds }),
    [highlightedId, receipts, extras, nameOf, membersById, labelsById, actor, selectedIds],
  )

  if (!room) {
    return (
      <View style={[styles.screen, styles.center, { backgroundColor: theme.chatBackground }]}>
        {/* Such as after leaving it, so there's always a way back */}
        {onBack && (
          <Pressable
            testID='room-back'
            style={[styles.missingBack, { top: insets.top + 8 }]}
            accessibilityRole='button'
            accessibilityLabel='Back'
            hitSlop={8}
            onPress={onBack}
          >
            <Icon name='chevron-back' size={28} color={theme.accent} />
          </Pressable>
        )}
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
  const isBroadcastRoom = room.post_permission === RoomPostPermission.admins
  const canPost = can(actor, isBroadcastRoom ? 'message.post_in_broadcast' : 'message.post', target)
  // Members of a broadcast room who can't post in it get no receipts, so no Message info but on their own
  const seesReceipts = !isBroadcastRoom || canPost
  // The backend gives upload URLs only to those who may upload, so the others are offered no photos or files
  const canSendFiles =
    canPost && can(actor, 'file.upload', { type: 'organisation', organisationId: room.organisation_id })
  const notSent = notSentOf(rejections).filter((message) => message.roomId === roomId)
  const notSaved = editsNotSavedOf(rejections).filter((edit) => messagesById.has(edit.messageId))
  const typing = typingUserIds(roomId).filter((typingId) => typingId !== userId)
  const name = supportUserId ? `${nameOf(supportUserId)} messaged the admins` : room.name
  const isBroadcast = room.post_permission === RoomPostPermission.admins
  let subtitle = members.length === 1 ? '1 member' : `${members.length} members`
  if (isBroadcast) subtitle = `Only admins post · ${subtitle}`
  // A room that hides its members sends a member only its admins and themselves, so a count would mislead
  if (room.members_hidden && !can(actor, 'room.add_member', target)) subtitle = 'Only admins post'
  if (typing.length > 0) {
    subtitle = `${typing.map((typingId) => nameOf(typingId).split(' ')[0]).join(', ')} ${typing.length === 1 ? 'is' : 'are'} typing…`
  }

  const dismiss = (rejectionId: string) => {
    dismissWriteRejection(db, rejectionId).catch((error: unknown) => {
      console.error('[ROOM] Could not dismiss the refused message', error)
    })
  }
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

  // A voice note to play, then each later one in the room, as WhatsApp does
  const voiceNoteOf = (attachment: AttachmentRow): VoiceNote => ({
    ...attachment,
    authorName: nameOf(messagesById.get(attachment.message_id)?.author_user_id ?? ''),
  })
  const playVoice = (attachment: AttachmentRow) => {
    const next = voiceQueueOf(messages, extras.attachmentsByMessage, attachment.message_id)
    voicePlayer.play(voiceNoteOf(attachment), next.map(voiceNoteOf))
  }
  // Records into the room, or the open thread. In the room, a note recorded while quoting a message answers it, so it
  // waits for that message's author until they play it
  const sendVoice = (threadId: string | null, threadUserId: string | null) => async (recording: Recording) => {
    const replyTo = threadId ? null : quoteRef.current
    await sendFiles(db, {
      roomId,
      workspaceId: workspace.id,
      organisationId: workspace.organisationId,
      userId,
      caption: '',
      threadId,
      threadUserId,
      replyToMessageId: replyTo?.messageId ?? null,
      files: [
        {
          uri: recording.uri,
          name: 'Voice note.aac',
          contentType: 'audio/aac',
          sizeBytes: null,
          durationMs: recording.durationMs,
          waveform: recording.waveform,
        },
      ],
      isHd: false,
    })
    if (replyTo) setQuote((shown) => (shown?.messageId === replyTo.messageId ? null : shown))
  }

  // A message's photos, videos and files, in the bubble's colours, with screen readers opening them from its actions
  const mediaOf = (message: MessageRow, isMine: boolean): Pick<BubbleProps, 'media' | 'mediaActions'> => {
    const attachments = extras.attachmentsByMessage.get(message.id) ?? []
    if (message.deleted_at || attachments.length === 0) return {}
    const open = (index: number) => {
      setViewing({ messageId: message.id, index })
    }
    const hasMedia = attachments.some(isMedia)
    return {
      media: (
        <MessageAttachments
          attachments={attachments}
          textColor={isMine ? theme.onAccent : theme.text}
          mutedColor={isMine ? `${theme.onAccent}b3` : theme.textMuted}
          accent={isMine ? theme.onAccent : theme.accent}
          onOpenMedia={open}
          isUnheard={extras.unheardMessageIds.has(message.id)}
          onPlayVoice={playVoice}
        />
      ),
      mediaActions: [
        ...(hasMedia
          ? [
              {
                name: 'media',
                label: 'Open the photos and videos',
                run: () => {
                  open(0)
                },
              },
            ]
          : []),
        ...attachments
          .filter((attachment) => attachment.kind === AttachmentKind.audio)
          .map((attachment) => ({
            name: `voice:${attachment.id}`,
            label: 'Play the voice note',
            run: () => {
              playVoice(attachment)
            },
          })),
        ...attachments
          .filter((attachment) => attachment.kind === AttachmentKind.file)
          .map((attachment) => ({
            name: `file:${attachment.id}`,
            label: `Open ${attachment.name}`,
            run: () => void openFile(request, attachment),
          })),
      ],
    }
  }

  // A poll or task drawn in the bubble's colours: the accent's own on the person's messages
  const cardOf = (message: MessageRow, isMine: boolean) => {
    if (message.deleted_at) return undefined
    const colours = {
      textColor: isMine ? theme.onAccent : theme.text,
      mutedColor: isMine ? `${theme.onAccent}b3` : theme.textMuted,
      accent: isMine ? theme.onAccent : theme.accent,
    }
    const poll = extras.pollsByMessage.get(message.id)
    if (poll) {
      return (
        <PollCard
          poll={poll}
          roomId={roomId}
          workspaceId={workspace.id}
          userId={userId}
          // Voting is reacting to the poll, which members of a broadcast room may do too
          canVote={canReact}
          areResultsHidden={Boolean(room.members_hidden) && !can(actor, 'room.add_member', target)}
          canClose={message.author_user_id === userId || can(actor, 'poll.close_any', target)}
          {...colours}
          onShowVotes={() => {
            setVotesOf(message.id)
          }}
        />
      )
    }
    const event = extras.eventsByMessage.get(message.id)
    if (event) {
      return (
        <EventCard
          event={event}
          roomName={name}
          isAuthor={event.authorUserId === userId}
          {...colours}
          onChange={() => {
            setChangingEvent(event)
          }}
        />
      )
    }
    const todo = extras.tasksByMessage.get(message.id)
    if (!todo) {
      if (message.thread_id || !findMentions(message.content).important) return undefined
      const { isAcknowledged, count, total } = acknowledgementsOf({
        members,
        authorUserId: message.author_user_id,
        acknowledgedUserIds: (extras.acknowledgedByMessage.get(message.id) ?? []).map((row) => row.user_id),
        userId,
      })
      return (
        <AcknowledgeCard
          isMine={message.author_user_id === userId}
          isAcknowledged={isAcknowledged}
          acknowledgedCount={count}
          memberCount={total}
          {...colours}
          onAcknowledge={() => {
            acknowledgeMessage(db, ids(message)).catch(logFailure('acknowledge the message'))
          }}
          onShowWho={() => {
            setSheet({ kind: 'info', message })
          }}
        />
      )
    }
    return (
      <TaskCard
        todo={todo}
        extras={extras}
        userId={userId}
        nameOf={nameOf}
        canReview={todo.sender_user_id === userId || can(actor, 'todo.review_any', target)}
        onOpenThread={(personId) => {
          openThread(message.id, personId)
        }}
        onShowProgress={() => {
          setProgressOf(message.id)
        }}
        fillTextColor={isMine ? theme.accent : theme.onAccent}
        {...colours}
      />
    )
  }

  const bubblePropsOf = (message: MessageRow, isFirstInRun: boolean, isLastInRun: boolean): BubbleProps => {
    const authorId = message.author_user_id
    const member = membersById.get(authorId)
    const repliedTo = message.reply_to_message_id ? messagesById.get(message.reply_to_message_id) : undefined
    const forward = extras.forwardsByMessage.get(message.id)
    const byEmoji = new Map<string, { emoji: string; count: number; isMine: boolean }>()
    for (const reaction of extras.reactionsByMessage.get(message.id) ?? []) {
      const entry = byEmoji.get(reaction.emoji) ?? { emoji: reaction.emoji, count: 0, isMine: false }
      byEmoji.set(reaction.emoji, {
        ...entry,
        count: entry.count + 1,
        isMine: entry.isMine || reaction.user_id === userId,
      })
    }
    const isMine = authorId === userId
    // Receipts say how far people read the room, not a thread, so a reply in one only shows it went
    const tick = isMine ? tickOf(message.seq, message.thread_id ? NO_RECEIPTS : receiptSeqs) : null
    // A message still on its way is grey, so what's in it takes the colours of anyone else's
    const isAccent = isMine && tick !== 'pending'
    const event = extras.eventsByMessage.get(message.id)
    const author = {
      name: nameOf(authorId),
      color: colorOfPerson(authorId),
      labels: parseJsonColumn<string[]>(member?.label_ids ?? null, []).flatMap(
        (labelId) => labelsById.get(labelId) ?? [],
      ),
    }

    return {
      message,
      isMine,
      isFirstInRun,
      isLastInRun,
      author,
      repliedTo: repliedTo
        ? {
            authorName: nameOf(repliedTo.author_user_id),
            authorColor: colorOfPerson(repliedTo.author_user_id),
            text: lineOf(repliedTo, nameOf),
          }
        : null,
      forwardedFrom: forward ? (forward.original_author_name ?? 'someone') : null,
      deletedLine: deletedLineOf(message, { userId, nameOf }),
      attachments: extras.attachmentsByMessage.get(message.id) ?? [],
      pollQuestion: extras.pollsByMessage.get(message.id)?.question ?? null,
      hasTask: extras.tasksByMessage.has(message.id),
      eventLine: event
        ? `${event.title}, ${eventWhenOf(event, new Date())}${event.isCancelled ? ', cancelled' : ''}`
        : null,
      reactions: [...byEmoji.values()],
      threadReplies: (extras.threadCountsByRoot.get(message.id) ?? [])
        .filter((row) => row.thread_user_id === null)
        .reduce((sum, row) => sum + row.replies, 0),
      tick,
      isAuthorHidden: extras.hiddenUserIds.has(authorId),
      isUnheard: extras.unheardMessageIds.has(message.id),
      isHighlighted: highlightedId === message.id,
      canReact,
      nameOf,
      onHashtag: (tag) => {
        onSearch({ words: `#${tag}`, roomId })
      },
      onPhone: setPhoneNumber,
      onOpenAuthor: isMine
        ? undefined
        : () => {
            setPerson({ userId: authorId, ...author, member })
          },
      onPressQuote: () => {
        if (repliedTo) jumpTo(repliedTo.id)
      },
      onReact: (emoji) => {
        handleReact(message.id, emoji)
      },
      onShowReactions: () => {
        setReactionsOf(message.id)
      },
      onOpenThread:
        thread || message.thread_id
          ? undefined
          : () => {
              openThread(message.id)
            },
      card: cardOf(message, isAccent),
      ...mediaOf(message, isAccent),
      onOpenActions: message.deleted_at
        ? undefined
        : () => {
            setFocused({ message, rect: null, isFirstInRun })
          },
    }
  }

  const ids = (message: MessageRow) => ({ messageId: message.id, roomId, workspaceId: workspace.id, userId })
  const logFailure = (what: string) => (error: unknown) => {
    console.error(`[ROOM] Could not ${what}`, error)
  }

  const handleAction = (id: MessageActionId, message: MessageRow) => {
    setFocused(null)
    if (id === 'thread') openThread(message.id)
    if (id === 'quote') {
      setEditing(null)
      setQuote({
        messageId: message.id,
        authorName: nameOf(message.author_user_id),
        authorColor: colorOfPerson(message.author_user_id),
        text: lineOf(message, nameOf),
      })
    }
    if (id === 'copy') void Clipboard.setStringAsync(stripFormatting(toEditableText(message.content, nameOf)))
    if (id === 'link') void Clipboard.setStringAsync(messageLinkOf(LINK_URL, { roomId, messageId: message.id }))
    if (id === 'edit') {
      setQuote(null)
      setEditing({ messageId: message.id, content: message.content, editBaseAt: message.edited_at })
    }
    if (id === 'save') {
      const write = extras.savedByMessage.has(message.id)
        ? unsaveMessage(db, { messageId: message.id, userId })
        : saveMessage(db, { messageId: message.id, roomId, userId, remindAt: null })
      write.catch(logFailure('save the message'))
    }
    if (id === 'select') setSelectedIds([message.id])
    // Back to the list on a phone, where the room shows its dot; beside the list on a tablet, it shows there already
    if (id === 'unread' && message.seq !== null) {
      updateRoomPreference(db, { userId, roomId }, { isMarkedUnread: true, unreadFromSeq: message.seq }).catch(
        logFailure('mark the message unread'),
      )
      onBack?.()
    }
    if (id === 'pin') {
      setPinned(db, { ...ids(message), isPinned: !extras.pinnedIds.has(message.id) }).catch(logFailure('pin'))
    }
    // After the focus view goes, as iOS can't show a sheet while another view is still going away
    if (id === 'forward' || id === 'report' || id === 'info' || id === 'remind' || id === 'task') {
      afterSheetCloses(() => {
        setSheet({ kind: id, message })
      })
    }
    if (id === 'hide') {
      Alert.alert(
        `Hide ${nameOf(message.author_user_id)}?`,
        "Their messages fold away for you, and don't notify you or count as unread. They aren't told.",
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Hide',
            style: 'destructive',
            onPress: () => {
              setHidden(db, { userId, hiddenUserId: message.author_user_id, isHidden: true }).catch(logFailure('hide'))
            },
          },
        ],
      )
    }
    if (id === 'delete') {
      // Deleting a task withdraws it, with everyone's answers; keep in step with the web's RoomScreen
      const isTask = extras.tasksByMessage.has(message.id)
      Alert.alert(
        isTask ? 'Withdraw this task?' : 'Delete this message?',
        isTask ? 'It leaves everyone’s tasks, with who has answered it.' : 'It is deleted for everyone in the room.',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Delete',
            style: 'destructive',
            onPress: () => {
              deleteMessage(db, message.id).catch(logFailure('delete'))
            },
          },
        ],
      )
    }
  }

  const actionsFor = (message: MessageRow) => {
    const author = membersById.get(message.author_user_id)
    return messageActionsOf({
      isMine: message.author_user_id === userId,
      hasText: message.content !== '',
      isPollTaskOrEvent:
        extras.pollsByMessage.has(message.id) ||
        extras.tasksByMessage.has(message.id) ||
        extras.eventsByMessage.has(message.id),
      isForward: extras.forwardsByMessage.has(message.id),
      isPinned: extras.pinnedIds.has(message.id),
      isSaved: extras.savedByMessage.get(message.id)?.remind_at === null,
      hasReminder: Boolean(extras.savedByMessage.get(message.id)?.remind_at),
      canPost,
      canMakeTask: can(actor, 'todo.create', target),
      canPin: can(actor, 'message.pin', target),
      seesReceipts,
      canDeleteAny: can(actor, 'message.delete_any', target),
      canDeleteOwn: can(actor, 'message.delete_own', { type: 'organisation', organisationId: room.organisation_id }),
      allowsForwarding: Boolean(room.allow_forwarding),
      // In an open thread, its first message too, whose own thread_id is null
      isInThread: Boolean(thread || message.thread_id),
      // The server refuses hiding someone who runs the room or workspace
      isAuthorAdmin: author?.role === RoomRole.admin || Boolean(author?.runs_workspace),
    })
  }

  // A message with its gestures, in the room and in a thread alike; quoting is only the room's
  const renderMessage = (message: MessageRow, isFirstInRun: boolean, isLastInRun: boolean) => {
    const isMine = message.author_user_id === userId
    if (selectedIds && !thread) {
      const isSelected = selectedIds.includes(message.id)
      // Only what may be forwarded, and has reached the server
      const isSelectable =
        !message.deleted_at && message.seq !== null && actionsFor(message).some((action) => action.id === 'select')
      // A ticked message stays untickable, though it was deleted or forwarding was turned off since
      const canToggle = isSelected || (isSelectable && selectedIds.length < FORWARD_MESSAGES_MAX)
      return (
        <Pressable
          testID={`select-${message.id}`}
          accessibilityRole='checkbox'
          accessibilityLabel={`${nameOf(message.author_user_id)}: ${lineOf(message, nameOf)}`}
          accessibilityState={{ checked: isSelected, disabled: !canToggle }}
          disabled={!canToggle}
          style={styles.selectRow}
          onPress={() => {
            setSelectedIds((current) =>
              current?.includes(message.id)
                ? current.filter((selectedId) => selectedId !== message.id)
                : [...(current ?? []), message.id],
            )
          }}
        >
          <View style={styles.selectMark}>
            {(isSelectable || isSelected) && (
              <Icon
                name={isSelected ? 'checkmark-circle' : 'ellipse-outline'}
                size={22}
                color={isSelected ? theme.accent : theme.textMuted}
              />
            )}
          </View>
          {/* What's in the bubble, such as links and players, waits until picking ends */}
          <View style={styles.selectBubble} pointerEvents='none'>
            <MessageBubble {...bubblePropsOf(message, isFirstInRun, isLastInRun)} />
          </View>
        </Pressable>
      )
    }
    return (
      <MessageGestures
        canQuote={canPost && !message.deleted_at && !thread}
        onQuote={() => {
          handleAction('quote', message)
        }}
        onInfo={
          (isMine || seesReceipts) && !message.deleted_at
            ? () => {
                handleAction('info', message)
              }
            : undefined
        }
        onLongPress={(rect) => {
          if (!message.deleted_at) setFocused({ message, rect, isFirstInRun })
        }}
        onDoubleTap={
          canReact && !message.deleted_at && extras.quickReactions[0]
            ? () => {
                handleReact(message.id, extras.quickReactions[0] ?? '')
              }
            : undefined
        }
      >
        <MessageBubble {...bubblePropsOf(message, isFirstInRun, isLastInRun)} />
      </MessageGestures>
    )
  }

  const notes = [
    room.auto_delete_hours !== null && `Messages here delete themselves after ${durationOf(room.auto_delete_hours)}.`,
    room.delete_at &&
      `This room is deleted on ${new Date(room.delete_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}.`,
  ].filter(Boolean)

  // A task's private thread shows where its person is with the task above the composer
  const threadTask = thread?.threadUserId ? extras.tasksByMessage.get(thread.rootId) : undefined

  return (
    <KeyboardAvoidingView
      style={[styles.screen, { backgroundColor: theme.chatBackground }]}
      // Padding on both: Expo's Android apps draw edge to edge, where the window no longer shrinks for the keyboard
      behavior='padding'
    >
      {/* Hidden from screen readers while the details cover it, which TalkBack would otherwise still reach */}
      <View
        style={styles.content}
        importantForAccessibility={isDetailsShown ? 'no-hide-descendants' : 'auto'}
        accessibilityElementsHidden={isDetailsShown}
      >
        {thread ? (
          <ThreadView
            roomId={roomId}
            roomName={name}
            rootId={thread.rootId}
            threadUserId={thread.threadUserId}
            userId={userId}
            nameOf={nameOf}
            renderMessage={renderMessage}
            rowData={rowData}
            onBack={closeThread}
            composer={
              <Composer
                key={`${thread.rootId}/${thread.threadUserId ?? ''}`}
                roomId={roomId}
                workspaceId={workspace.id}
                userId={userId}
                members={mentionable}
                canPost={canPost}
                canMentionAll={can(actor, 'message.mention_all', target)}
                quote={null}
                onClearQuote={() => undefined}
                onRestoreQuote={() => undefined}
                editing={editing}
                onDoneEditing={() => {
                  setEditing(null)
                }}
                thread={{ rootId: thread.rootId, userId: thread.threadUserId }}
                onAttach={
                  canSendFiles
                    ? () => {
                        setAttachTo({ threadId: thread.rootId, threadUserId: thread.threadUserId })
                        setAttaching('menu')
                      }
                    : undefined
                }
                onSendVoice={canSendFiles ? sendVoice(thread.rootId, thread.threadUserId) : undefined}
                onOpenFiles={canSendFiles ? openFilesDraft(thread.rootId, thread.threadUserId) : undefined}
                onCamera={
                  canSendFiles
                    ? () => {
                        setAttachTo({ threadId: thread.rootId, threadUserId: thread.threadUserId })
                        setAttaching('camera')
                      }
                    : undefined
                }
              />
            }
            banner={
              threadTask &&
              thread.threadUserId && (
                <TaskThreadBar
                  todo={threadTask}
                  personId={thread.threadUserId}
                  extras={extras}
                  userId={userId}
                  canReview={threadTask.sender_user_id === userId || can(actor, 'todo.review_any', target)}
                  nameOf={nameOf}
                />
              )
            }
          />
        ) : (
          <>
            {selectedIds ? (
              <SelectionBar
                count={selectedIds.length}
                onCancel={stopSelecting}
                onForward={() => {
                  setForwardingSelected(true)
                }}
              />
            ) : (
              <RoomHeader
                name={name}
                subtitle={subtitle}
                isTyping={typing.length > 0}
                onBack={onBack}
                onOpenDetails={() => {
                  Keyboard.dismiss()
                  setDetailsShown(true)
                }}
                onSearch={() => {
                  onSearch({ roomId })
                }}
              />
            )}
            {/* Beside the list on a wide screen, the tab's own shows it */}
            {!isWide && <MiniPlayer />}
            {!isWide && <RecordingBar exceptRoomId={roomId} />}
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
                    {extras.pinned.length > 1
                      ? ` ${(pinIndex % extras.pinned.length) + 1} of ${extras.pinned.length}`
                      : ''}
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
              <View style={styles.list}>
                <LegendList
                  ref={listRef}
                  style={styles.list}
                  data={timeline}
                  keyExtractor={(item) => item.key}
                  estimatedItemSize={64}
                  initialScrollIndex={initialIndex}
                  onScrollBeginDrag={() => {
                    if (settleScroll.current) clearTimeout(settleScroll.current)
                    hasScrolled.current = true
                  }}
                  onMomentumScrollBegin={() => {
                    hasScrolled.current = true
                  }}
                  onScroll={({ nativeEvent: { contentOffset, contentSize, layoutMeasurement } }) => {
                    setScrolledUp(contentSize.height - layoutMeasurement.height - contentOffset.y > SHOW_NEWEST_PX)
                  }}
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
                  ListFooterComponent={
                    <View style={styles.footer}>
                      {notSaved.map((edit) => (
                        <View key={edit.rejectionId} testID='room-not-saved' style={styles.notSent}>
                          <View
                            style={[
                              styles.notSentBubble,
                              { borderColor: theme.danger, backgroundColor: theme.background },
                            ]}
                          >
                            <Text style={{ color: theme.text }}>{toEditableText(edit.text, nameOf)}</Text>
                            <Text style={[styles.notSentReason, { color: theme.danger }]}>
                              Your change wasn&apos;t saved. {edit.reason}
                            </Text>
                          </View>
                          <View style={styles.notSentActions}>
                            <Pressable
                              accessibilityRole='button'
                              hitSlop={8}
                              onPress={() => void Clipboard.setStringAsync(toEditableText(edit.text, nameOf))}
                            >
                              <Text style={[styles.notSentAction, { color: theme.accent }]}>Copy</Text>
                            </Pressable>
                            <Pressable
                              accessibilityRole='button'
                              accessibilityLabel='Delete the change that was not saved'
                              hitSlop={8}
                              onPress={() => {
                                dismiss(edit.rejectionId)
                              }}
                            >
                              <Text style={[styles.notSentAction, { color: theme.textMuted }]}>Delete</Text>
                            </Pressable>
                          </View>
                        </View>
                      ))}
                      {notSent.map((message) => (
                        <View key={message.rejectionId} testID='room-not-sent' style={styles.notSent}>
                          <View
                            style={[
                              styles.notSentBubble,
                              { borderColor: theme.danger, backgroundColor: theme.background },
                            ]}
                          >
                            <Text style={{ color: theme.text }}>{toEditableText(message.text, nameOf)}</Text>
                            <Text style={[styles.notSentReason, { color: theme.danger }]}>
                              Not sent. {message.reason}
                            </Text>
                          </View>
                          <View style={styles.notSentActions}>
                            <Pressable
                              accessibilityRole='button'
                              hitSlop={8}
                              onPress={() => void Clipboard.setStringAsync(toEditableText(message.text, nameOf))}
                            >
                              <Text style={[styles.notSentAction, { color: theme.accent }]}>Copy</Text>
                            </Pressable>
                            {canPost && (
                              <Pressable
                                testID='room-not-sent-retry'
                                accessibilityRole='button'
                                hitSlop={8}
                                onPress={() => {
                                  // Dismissed first, so a second tap finds nothing to send again
                                  dismiss(message.rejectionId)
                                  postMessage(db, {
                                    roomId,
                                    workspaceId: workspace.id,
                                    userId,
                                    content: message.text,
                                    replyToMessageId: message.replyToMessageId,
                                  }).catch((error: unknown) => {
                                    console.error('[ROOM] Could not write the message again', error)
                                  })
                                }}
                              >
                                <Text style={[styles.notSentAction, { color: theme.accent }]}>Try again</Text>
                              </Pressable>
                            )}
                            <Pressable
                              accessibilityRole='button'
                              accessibilityLabel='Delete the unsent message'
                              hitSlop={8}
                              onPress={() => {
                                dismiss(message.rejectionId)
                              }}
                            >
                              <Text style={[styles.notSentAction, { color: theme.textMuted }]}>Delete</Text>
                            </Pressable>
                          </View>
                        </View>
                      ))}
                    </View>
                  }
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

                    return renderMessage(item.message, item.isFirstInRun, item.isLastInRun)
                  }}
                />
                {isScrolledUp && (
                  <Pressable
                    testID='room-jump-newest'
                    accessibilityRole='button'
                    accessibilityLabel='Newest messages'
                    hitSlop={8}
                    style={[styles.newest, { backgroundColor: theme.surfaceRaised, borderColor: theme.line }]}
                    onPress={() => {
                      // The reader's own move, so the room stops keeping to where it opened
                      if (settleScroll.current) clearTimeout(settleScroll.current)
                      hasScrolled.current = true
                      void listRef.current?.scrollToEnd({ animated: true })
                    }}
                  >
                    <Icon name='arrow-down' size={20} color={theme.accent} />
                  </Pressable>
                )}
              </View>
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
            <Composer
              roomId={roomId}
              workspaceId={workspace.id}
              userId={userId}
              members={mentionable}
              canPost={canPost}
              canMentionAll={can(actor, 'message.mention_all', target)}
              quote={quote}
              onClearQuote={() => {
                setQuote(null)
              }}
              onRestoreQuote={setQuote}
              editing={editing}
              onDoneEditing={() => {
                setEditing(null)
              }}
              onAttach={
                canPost
                  ? () => {
                      setAttachTo({ threadId: null, threadUserId: null })
                      setAttaching('menu')
                    }
                  : undefined
              }
              onSendVoice={canSendFiles ? sendVoice(null, null) : undefined}
              onOpenFiles={canSendFiles ? openFilesDraft(null, null) : undefined}
              onCamera={
                canSendFiles
                  ? () => {
                      setAttachTo({ threadId: null, threadUserId: null })
                      setAttaching('camera')
                    }
                  : undefined
              }
            />
          </>
        )}
      </View>
      {!isKeyboardShown && <View style={{ height: insets.bottom, backgroundColor: theme.background }} />}
      {focused && (
        <FocusOverlay
          bubble={bubblePropsOf(focused.message, focused.isFirstInRun, true)}
          rect={focused.rect}
          actions={actionsFor(focused.message)}
          quickReactions={canReact ? extras.quickReactions : []}
          onReact={(emoji) => {
            handleReact(focused.message.id, emoji)
            setFocused(null)
          }}
          onAction={(id) => {
            handleAction(id, focused.message)
          }}
          onClose={() => {
            setFocused(null)
          }}
        />
      )}
      <TaskProgressSheet
        todo={progressOf ? (extras.tasksByMessage.get(progressOf) ?? null) : null}
        extras={extras}
        userId={userId}
        nameOf={nameOf}
        onOpenThread={(personId) => {
          if (progressOf) openThread(progressOf, personId)
        }}
        onClose={() => {
          setProgressOf(null)
        }}
      />
      <AttachmentSheet
        visible={attaching === 'menu'}
        canSendTasks={!attachTo.threadId && can(actor, 'todo.create', target)}
        canSendPolls={!attachTo.threadId}
        canSendEvents={!attachTo.threadId}
        canSendFiles={canSendFiles}
        onClose={() => {
          setAttaching(null)
        }}
        onPick={setPicked}
        onChoose={setAttaching}
      />
      {attaching === 'camera' && (
        <CameraScreen
          onCapture={(file) => {
            setAttaching(null)
            setPicked([file])
          }}
          onClose={() => {
            setAttaching(null)
          }}
        />
      )}
      {picked && (
        <SendFilesScreen
          files={picked}
          initialCaption={pickedCaption}
          initialHd={pickedHd}
          onChangeFiles={setPicked}
          onChangeDraft={handlePickedDraft}
          onSend={async (caption, isHd) => {
            await sendFiles(db, {
              roomId,
              workspaceId: workspace.id,
              organisationId: workspace.organisationId,
              userId,
              caption,
              threadId: attachTo.threadId,
              threadUserId: attachTo.threadUserId,
              files: picked,
              isHd,
            })
            closePicked()
          }}
          onClose={closePicked}
        />
      )}
      {viewing && (
        <MediaViewer
          media={(extras.attachmentsByMessage.get(viewing.messageId) ?? []).filter(isMedia)}
          startIndex={viewing.index}
          onClose={() => {
            setViewing(null)
          }}
        />
      )}
      <PollSheet
        room={{ roomId, workspaceId: workspace.id, userId }}
        members={members}
        canAsk={can(actor, 'todo.create', target)}
        visible={attaching === 'poll'}
        onClose={() => {
          setAttaching(null)
        }}
      />
      <EventSheet
        key={changingEvent?.id ?? 'new'}
        room={{ roomId, workspaceId: workspace.id, userId }}
        event={changingEvent}
        visible={attaching === 'event' || changingEvent !== null}
        onClose={() => {
          setAttaching(null)
          setChangingEvent(null)
        }}
      />
      <TaskSheet
        room={{ roomId, workspaceId: workspace.id, userId }}
        members={members}
        quoting={(() => {
          if (sheet?.kind === 'task') {
            const { message } = sheet
            return { messageId: message.id, name: nameOf(message.author_user_id), text: lineOf(message, nameOf) }
          }
          // Made from the composer while replying, it answers that message
          if (attaching === 'task' && quote) {
            return { messageId: quote.messageId, name: quote.authorName, text: quote.text }
          }
          return null
        })()}
        visible={attaching === 'task' || sheet?.kind === 'task'}
        onSent={() => {
          if (attaching === 'task') setQuote(null)
        }}
        onClose={() => {
          setAttaching(null)
          setSheet(null)
        }}
      />
      <ForwardSheet
        messageIds={(() => {
          if (sheet?.kind === 'forward') return [sheet.message.id]
          if (!isForwardingSelected || !selectedIds) return null
          // Oldest first, as each room gets them in this order
          return selectedIds
            .flatMap((selectedId) => messagesById.get(selectedId) ?? [])
            .sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0))
            .map((message) => message.id)
        })()}
        workspaceId={workspace.id}
        onClose={() => {
          setSheet(null)
          setForwardingSelected(false)
        }}
        onForwarded={stopSelecting}
      />
      <DateTimeSheet
        visible={sheet?.kind === 'remind'}
        title='Remind me'
        verb='Remind me'
        suggestions={reminderTimes}
        initial={(() => {
          const remindAt = sheet && extras.savedByMessage.get(sheet.message.id)?.remind_at
          return remindAt && new Date(remindAt) > new Date() ? new Date(remindAt) : undefined
        })()}
        onPick={(time) => {
          if (sheet) {
            // A reminder saves the message too, and setting it again moves it
            saveMessage(db, { messageId: sheet.message.id, roomId, userId, remindAt: time.toISOString() }).catch(
              logFailure('set the reminder'),
            )
          }
          setSheet(null)
        }}
        onClose={() => {
          setSheet(null)
        }}
      />
      <ReportSheet
        messageId={sheet?.kind === 'report' ? sheet.message.id : null}
        onClose={() => {
          setSheet(null)
        }}
      />
      <MessageInfoSheet
        message={sheet?.kind === 'info' ? sheet.message : null}
        userId={userId}
        members={members}
        receipts={receipts}
        reactions={sheet?.kind === 'info' ? (extras.reactionsByMessage.get(sheet.message.id) ?? []) : []}
        nameOf={nameOf}
        acknowledgedUserIds={
          sheet?.kind === 'info' && findMentions(sheet.message.content).important
            ? (extras.acknowledgedByMessage.get(sheet.message.id) ?? []).map((row) => row.user_id)
            : null
        }
        onNudge={async (nudgedUserId) => {
          if (sheet?.kind !== 'info') return false
          try {
            await request(`/messages/${sheet.message.id}/nudges`, { method: 'POST', body: { userId: nudgedUserId } })
            return true
          } catch (error) {
            Alert.alert('Couldn’t nudge them', error instanceof Error ? error.message : 'Try again.')
            return false
          }
        }}
        onClose={() => {
          setSheet(null)
        }}
      />
      <PollVotesSheet
        poll={votesOf ? (extras.pollsByMessage.get(votesOf) ?? null) : null}
        userId={userId}
        nameOf={nameOf}
        onClose={() => {
          setVotesOf(null)
        }}
      />
      <PersonSheet
        person={person}
        workspaceId={workspace.id}
        canSeeStatus={can(actor, 'member.list', {
          type: 'workspace',
          organisationId: room.organisation_id,
          workspaceId: room.workspace_id,
        })}
        onClose={() => {
          setPerson(null)
        }}
      />
      <PhoneSheet
        number={phoneNumber}
        onClose={() => {
          setPhoneNumber(null)
        }}
      />
      <ReactionsSheet
        reactions={reactionsOf ? (extras.reactionsByMessage.get(reactionsOf) ?? []) : []}
        userId={userId}
        nameOf={nameOf}
        visible={reactionsOf !== null}
        onClose={() => {
          setReactionsOf(null)
        }}
      />
      {isDetailsShown && (
        <View style={StyleSheet.absoluteFill} accessibilityViewIsModal>
          <RoomDetails
            room={room}
            members={members}
            userId={userId}
            canInRoom={(action) => can(actor, action, target)}
            extras={extras}
            nameOf={nameOf}
            canManageLabels={can(actor, 'label.manage', {
              type: 'workspace',
              organisationId: room.organisation_id,
              workspaceId: room.workspace_id,
            })}
            canInvite={can(actor, 'member.invite', {
              type: 'workspace',
              organisationId: room.organisation_id,
              workspaceId: room.workspace_id,
            })}
            canSeeStatus={can(actor, 'member.list', {
              type: 'workspace',
              organisationId: room.organisation_id,
              workspaceId: room.workspace_id,
            })}
            onBack={closeDetails}
            // Gone from the person's rooms, so back to the list, or the empty pane beside it
            onLeft={() => {
              closeDetails()
              onBack?.()
            }}
            onJumpTo={(messageId) => {
              setDetailsShown(false)
              jumpTo(messageId)
            }}
          />
        </View>
      )}
    </KeyboardAvoidingView>
  )
}

/**
 * A room, for reading: its header and pinned messages, then its messages and events, opening at the first one the
 * person hasn't read. Reading marks it read.
 */
const RoomScreen = ({ roomId, onBack, onSearch, place }: Props) => {
  const theme = useTheme()
  const { session } = useSession()
  const userId = session?.userId ?? ''

  // Its pushes don't show while it's on screen
  useFocusEffect(
    useCallback(() => {
      setRoomOnScreen({ userId, roomId })
      return () => {
        clearRoomOnScreen({ userId, roomId })
      }
    }, [userId, roomId]),
  )
  const readSeqAtOpen = useReadSeqAtOpen({ userId, roomId })

  if (readSeqAtOpen === null) return <View style={[styles.screen, { backgroundColor: theme.chatBackground }]} />
  return <Room roomId={roomId} onBack={onBack} onSearch={onSearch} place={place} readSeqAtOpen={readSeqAtOpen} />
}

export default RoomScreen

const styles = StyleSheet.create({
  content: { flex: 1 },
  screen: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center', padding: 32 },
  missingBack: { position: 'absolute', left: 12 },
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
  footer: { paddingBottom: 12 },
  notSent: { alignItems: 'flex-end', paddingHorizontal: 10, marginTop: 8, gap: 4 },
  notSentBubble: {
    maxWidth: '80%',
    borderWidth: 1,
    borderRadius: 18,
    paddingHorizontal: 12,
    paddingVertical: 7,
    gap: 4,
  },
  notSentReason: { fontSize: 12 },
  notSentActions: { flexDirection: 'row', gap: 16, paddingHorizontal: 6 },
  notSentAction: { fontSize: 14, fontWeight: '600' },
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
  newest: {
    position: 'absolute',
    right: 12,
    bottom: 12,
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectRow: { flexDirection: 'row', alignItems: 'center' },
  selectMark: { width: 36, alignItems: 'center' },
  selectBubble: { flex: 1 },
})
