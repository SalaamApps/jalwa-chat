import durationOf from '@jalwa/client/durationOf'
import messagePreviewOf from '@jalwa/client/messagePreviewOf'
import type { MessageActionId } from '@jalwa/client/messageActionsOf'
import { toEditableText } from '@jalwa/client/mentionText'
import notSentOf, { editsNotSavedOf } from '@jalwa/client/notSentOf'
import type { AttachmentRow } from '@jalwa/client/queries/selectRoomAttachments'
import type { MessageRow } from '@jalwa/client/queries/selectRoomMessages'
import timelineOf from '@jalwa/client/timelineOf'
import voiceQueueOf from '@jalwa/client/voiceQueueOf'
import deleteMessage from '@jalwa/client/writes/deleteMessage'
import dismissWriteRejection from '@jalwa/client/writes/dismissWriteRejection'
import postMessage from '@jalwa/client/writes/postMessage'
import saveMessage from '@jalwa/client/writes/saveMessage'
import setHidden from '@jalwa/client/writes/setHidden'
import setPinned from '@jalwa/client/writes/setPinned'
import unsaveMessage from '@jalwa/client/writes/unsaveMessage'
import updateRoomPreference from '@jalwa/client/writes/updateRoomPreference'
import useClientDatabase from '@jalwa/hooks/useClientDatabase'
import useMarkRead from '@jalwa/hooks/useMarkRead'
import useMessage from '@jalwa/hooks/useMessage'
import usePeopleNames from '@jalwa/hooks/usePeopleNames'
import useReadSeqAtOpen from '@jalwa/hooks/useReadSeqAtOpen'
import { receiptSeqsOf } from '@jalwa/client/tickOf'
import useReadReceipts from '@jalwa/hooks/useReadReceipts'
import useRoomAndMembers from '@jalwa/hooks/useRoomAndMembers'
import useRoomExtras from '@jalwa/hooks/useRoomExtras'
import useRoomMessages from '@jalwa/hooks/useRoomMessages'
import useWriteRejections from '@jalwa/hooks/useWriteRejections'
import { FORWARD_MESSAGES_MAX } from '@jalwa/shared/limits'
import { messageLinkOf } from '@jalwa/shared/appLinks'
import { stripFormatting } from '@jalwa/shared/formatting'
import { findMentions } from '@jalwa/shared/mentions'
import { RoomEventType } from '@jalwa/shared/messages'
import type { Action } from '@jalwa/shared/permissions/actions'
import can from '@jalwa/shared/permissions/can'
import { RoomPostPermission } from '@jalwa/shared/rooms'
import { Link, useNavigate } from '@tanstack/react-router'
import { cn } from 'cn'
import { ArrowDown, AtSign, ChevronLeft, Megaphone, PanelRight, Pin, Search } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'

import request from '../api/request.ts'
import { useConfirm } from '../components/ConfirmContext.tsx'
import InitialsAvatar from '../components/InitialsAvatar.tsx'
import { Button } from '../components/ui/button.tsx'
import { Checkbox } from '../components/ui/checkbox.tsx'
import useIsPhone from '../components/useIsPhone.ts'
import { useTyping } from '../data/TypingContext.tsx'
import { useWorkspace } from '../shell/WorkspaceContext.tsx'
import Composer, { type ComposerHandle } from './Composer.tsx'
import DropZone from './DropZone.tsx'
import ForwardDialog from './ForwardDialog.tsx'
import lineOf from './lineOf.ts'
import SelectionBar from './SelectionBar.tsx'
import MediaViewer from './MediaViewer.tsx'
import { isMedia } from './MessageAttachments.tsx'
import MessageBubble from './MessageBubble.tsx'
import MessageInfoDialog from './MessageInfoDialog.tsx'
import RemindDialog from './RemindDialog.tsx'
import ReportDialog from './ReportDialog.tsx'
import { type Editing, type Panel, RoomContext } from './RoomContext.tsx'
import TaskDialog from './TaskDialog.tsx'
import RoomDetails from './RoomDetails.tsx'
import TaskProgressDialog from './TaskProgressDialog.tsx'
import ThreadPanel from './ThreadPanel.tsx'
import usePageVisible from './usePageVisible.ts'
import { useVoicePlayer, VoicePlayerProvider } from './VoicePlayerContext.tsx'

type Props = {
  roomId: string
  // A message to show, from a link to it
  messageId?: string
  // With a task's message, the person whose private thread on it opens, as for a hand-in from Tasks
  threadUserId?: string
}

type Sheet = { kind: 'forward' | 'report' | 'info' | 'remind' | 'task'; message: MessageRow }

const PAGE_SIZE = 100
// How long a message jumped to stays outlined
const HIGHLIGHT_MS = 1500
// How far up the reader scrolls before a button offers the way back down. Keep in step with the phone's RoomScreen
const SHOW_NEWEST_PX = 600

const newestSeqOf = (messages: MessageRow[]) => Math.max(0, ...messages.map((message) => message.seq ?? 0))

const logFailure = (what: string) => (error: unknown) => {
  console.error(`[ROOM] Could not ${what}`, error)
}

const Room = ({ roomId, messageId, threadUserId, readSeqAtOpen }: Props & { readSeqAtOpen: number }) => {
  const db = useClientDatabase()
  const navigate = useNavigate()
  const confirm = useConfirm()
  const { me, actor, workspace } = useWorkspace()
  const userId = me.user.id
  const { typingUserIds } = useTyping()
  const voicePlayer = useVoicePlayer()
  const isVisible = usePageVisible()
  const list = useRef<HTMLDivElement>(null)
  const olderEdge = useRef<HTMLDivElement>(null)
  const composer = useRef<ComposerHandle>(null)
  const [panel, setPanel] = useState<Panel>(null)
  const [quote, setQuote] = useState<MessageRow | null>(null)
  const [editing, setEditing] = useState<Editing | null>(null)
  const [highlightedId, setHighlightedId] = useState<string | null>(null)
  const [jumpingTo, setJumpingTo] = useState<string | null>(null)
  const [sheet, setSheet] = useState<Sheet | null>(null)
  // The messages picked to forward together, from Select in a message's menu; null while not picking
  const [selectedIds, setSelectedIds] = useState<string[] | null>(null)
  const [isForwardingSelected, setForwardingSelected] = useState(false)
  const [viewing, setViewing] = useState<{ messageId: string; index: number } | null>(null)
  const [progressOf, setProgressOf] = useState<string | null>(null)
  const [pinIndex, setPinIndex] = useState(0)
  const [mentionIndex, setMentionIndex] = useState(0)
  const [isScrolledUp, setScrolledUp] = useState(false)

  const { nameOf } = usePeopleNames(workspace.id)
  const extras = useRoomExtras({ roomId, workspaceId: workspace.id, userId })
  const { receipts } = useReadReceipts(roomId)
  const receiptSeqs = useMemo(() => receiptSeqsOf(receipts, userId), [receipts, userId])
  const { rejections } = useWriteRejections()
  const {
    room: roomRow,
    supportUserId,
    members,
    isLoading: isLoadingRoom,
  } = useRoomAndMembers({ roomId, organisationId: workspace.organisation_id })
  const membersById = useMemo(() => new Map(members.map((member) => [member.user_id, member])), [members])
  const { messages, events, hasOlder, loadOlder, isLoading, error } = useRoomMessages(roomId, { pageSize: PAGE_SIZE })
  // What comes while the tab is hidden isn't read yet
  useMarkRead({ userId, roomId, threadId: null, newestSeq: isVisible ? newestSeqOf(messages) : 0 })

  const room = useMemo(
    () => (roomRow && supportUserId ? { ...roomRow, name: `${nameOf(supportUserId)} messaged the admins` } : roomRow),
    [roomRow, supportUserId, nameOf],
  )

  // An admin whose devices don't hold every room brings this one onto them while they read it
  const isJoined = room ? Boolean(room.joined) : undefined
  useEffect(() => {
    if (isJoined === false) void request(`/rooms/${roomId}/open`, { method: 'POST' }).catch(() => undefined)
  }, [isJoined, roomId])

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

  // Opens at the "New messages" line once the first page is in; the list starts at the newest by itself
  const hasOpened = useRef(false)
  useEffect(() => {
    if (hasOpened.current || isLoading) return
    hasOpened.current = true
    if (!messageId) list.current?.querySelector('[data-unread-line]')?.scrollIntoView({ block: 'start' })
  }, [isLoading, messageId])

  // Sending takes the person to the bottom, where their message is. Only a message written since the room opened
  const openedAt = useRef(new Date().toISOString())
  const newest = messages.at(-1)
  const scrolledToSent = useRef<string | null>(null)
  useEffect(() => {
    if (!newest || newest.author_user_id !== userId || newest.seq !== null) return
    if (newest.client_created_at < openedAt.current || scrolledToSent.current === newest.id) return
    scrolledToSent.current = newest.id
    list.current?.scrollTo({ top: 0, behavior: 'smooth' })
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
  const lengthAtLoad = useRef<number | null>(null)
  useEffect(() => {
    if (!jumpingTo) return
    if (messagesById.has(jumpingTo)) {
      requestAnimationFrame(() => {
        document.getElementById(`message-${jumpingTo}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' })
      })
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
  }, [jumpingTo, messagesById, messages.length, hasOlder, loadOlder])

  const jumpTo = useCallback((id: string) => {
    lengthAtLoad.current = null
    setJumpingTo(id)
  }, [])

  // Opened at a message: it goes there once the first page is in, and opens the thread it is in
  const { message: linked } = useMessage(messageId ?? null)
  const isLinkShown = useRef(false)
  useEffect(() => {
    if (!messageId || isLoading || isLinkShown.current || !linked) return
    isLinkShown.current = true
    if (linked.room_id !== roomId) return
    if (linked.thread_id) setPanel({ kind: 'thread', rootId: linked.thread_id, threadUserId: linked.thread_user_id })
    else if (threadUserId) setPanel({ kind: 'thread', rootId: linked.id, threadUserId })
    jumpTo(linked.thread_id ?? linked.id)
  }, [messageId, threadUserId, isLoading, linked, roomId, jumpTo])

  // Older pages come in as the reader nears the top
  useEffect(() => {
    const edge = olderEdge.current
    if (!edge || !hasOlder || isLoading) return
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) loadOlder()
      },
      { root: list.current, rootMargin: '400px 0px 0px 0px' },
    )
    observer.observe(edge)
    return () => {
      observer.disconnect()
    }
  }, [hasOlder, isLoading, loadOlder])

  // On a phone the panel covers the room, which is inert behind it, so focus moves into the panel
  const isPhone = useIsPhone()
  const panelRef = useRef<HTMLElement>(null)
  const panelKind = panel?.kind
  useEffect(() => {
    if (!isPhone || !panelKind || panelRef.current?.contains(document.activeElement)) return
    panelRef.current?.focus()
  }, [isPhone, panelKind])

  // Escape closes what is open beside the room, unless a dialog or menu takes it first
  useEffect(() => {
    if (!panel) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      if (document.querySelector('[role=dialog], [role=menu], [role=alertdialog]')) return
      setPanel(null)
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [panel])

  // Escape stops picking messages, unless a dialog or menu takes it first
  const isSelecting = selectedIds !== null
  useEffect(() => {
    if (!isSelecting) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      if (document.querySelector('[role=dialog], [role=menu], [role=alertdialog]')) return
      setSelectedIds(null)
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [isSelecting])

  const canInRoom = useCallback(
    (action: Action) =>
      room
        ? can(actor, action, {
            type: 'room',
            organisationId: room.organisation_id,
            workspaceId: room.workspace_id,
            roomId,
          })
        : false,
    [actor, room, roomId],
  )
  const organisationId = room?.organisation_id ?? ''
  const isBroadcast = room?.post_permission === RoomPostPermission.admins
  const canPost = canInRoom(isBroadcast ? 'message.post_in_broadcast' : 'message.post')
  // The backend gives upload links only to those who may upload, so the others are offered no files
  const canSendFiles = canPost && can(actor, 'file.upload', { type: 'organisation', organisationId })
  const canDeleteOwn = can(actor, 'message.delete_own', { type: 'organisation', organisationId })

  const handleAction = useCallback(
    (id: MessageActionId, message: MessageRow) => {
      const ids = { messageId: message.id, roomId, workspaceId: workspace.id, userId }
      const openThread = () => {
        setEditing(null)
        setPanel({ kind: 'thread', rootId: message.id, threadUserId: null })
      }
      const copy = (text: string, done: string) => {
        navigator.clipboard.writeText(text).then(() => toast.success(done), logFailure('copy'))
      }
      const actions: Record<MessageActionId, () => void> = {
        thread: openThread,
        quote: () => {
          setEditing(null)
          setQuote(message)
        },
        copy: () => {
          copy(stripFormatting(toEditableText(message.content, nameOf)), 'Copied.')
        },
        link: () => {
          copy(messageLinkOf(window.location.origin, { roomId, messageId: message.id }), 'Link copied.')
        },
        edit: () => {
          setQuote(null)
          setEditing({
            messageId: message.id,
            content: message.content,
            editBaseAt: message.edited_at,
            threadId: message.thread_id,
          })
        },
        save: () => {
          const write = extras.savedByMessage.has(message.id)
            ? unsaveMessage(db, { messageId: message.id, userId })
            : saveMessage(db, { messageId: message.id, roomId, userId, remindAt: null })
          write.catch(logFailure('save the message'))
        },
        remind: () => {
          setSheet({ kind: 'remind', message })
        },
        // The room's dot in the list says so; it opens here next time
        unread: () => {
          if (message.seq === null) return
          updateRoomPreference(db, { userId, roomId }, { isMarkedUnread: true, unreadFromSeq: message.seq }).then(
            () => toast.success('Marked unread from here.'),
            logFailure('mark the message unread'),
          )
        },
        task: () => {
          setSheet({ kind: 'task', message })
        },
        forward: () => {
          setSheet({ kind: 'forward', message })
        },
        select: () => {
          setSelectedIds([message.id])
        },
        pin: () => {
          setPinned(db, { ...ids, isPinned: !extras.pinnedIds.has(message.id) }).catch(logFailure('pin'))
        },
        info: () => {
          setSheet({ kind: 'info', message })
        },
        report: () => {
          setSheet({ kind: 'report', message })
        },
        hide: () => {
          void confirm({
            title: `Hide ${nameOf(message.author_user_id)}?`,
            description:
              'Their messages fold away for you, and don’t notify you or count as unread. They aren’t told. You can show them again under Settings.',
            confirmLabel: 'Hide',
            isDestructive: true,
          }).then((isConfirmed) => {
            if (isConfirmed) {
              setHidden(db, { userId, hiddenUserId: message.author_user_id, isHidden: true }).catch(logFailure('hide'))
            }
          })
        },
        delete: () => {
          // Deleting a task withdraws it, with everyone's answers; keep in step with the phone's RoomScreen
          const isTask = extras.tasksByMessage.has(message.id)
          void confirm({
            title: isTask ? 'Withdraw this task?' : 'Delete this message?',
            description: isTask
              ? 'It leaves everyone’s tasks, with who has answered it.'
              : 'It is deleted for everyone in the room.',
            confirmLabel: 'Delete',
            isDestructive: true,
          }).then((isConfirmed) => {
            if (isConfirmed) deleteMessage(db, message.id).catch(logFailure('delete'))
          })
        },
      }
      actions[id]()
    },
    [db, confirm, extras.savedByMessage, extras.pinnedIds, extras.tasksByMessage, nameOf, roomId, userId, workspace.id],
  )

  // A tag searches for itself in this room; taking the room's filter off searches every room
  const handleHashtag = useCallback(
    (tag: string) => {
      void navigate({
        to: '/w/$workspaceId/search',
        params: { workspaceId: workspace.id },
        search: { q: `#${tag}`, room: roomId },
      })
    },
    [navigate, workspace.id, roomId],
  )

  const contextValue = useMemo(
    () =>
      room && {
        room,
        members,
        membersById,
        userId,
        nameOf,
        extras,
        receipts,
        receiptSeqs,
        canInRoom,
        canPost,
        canSendFiles,
        canDeleteOwn,
        panel,
        setPanel,
        quote,
        setQuote,
        editing,
        setEditing,
        highlightedId,
        jumpTo,
        onAction: handleAction,
        onHashtag: handleHashtag,
      },
    [
      room,
      members,
      membersById,
      userId,
      nameOf,
      extras,
      receipts,
      receiptSeqs,
      canInRoom,
      canPost,
      canSendFiles,
      canDeleteOwn,
      panel,
      quote,
      editing,
      highlightedId,
      jumpTo,
      handleAction,
      handleHashtag,
    ],
  )

  const handleOpenMedia = useCallback((message: MessageRow, index: number) => {
    setViewing({ messageId: message.id, index })
  }, [])
  // A voice note plays, then each later one in the room, as on the phone
  const handlePlayVoice = useCallback(
    (attachment: AttachmentRow) => {
      voicePlayer.play(attachment, voiceQueueOf(messages, extras.attachmentsByMessage, attachment.message_id))
    },
    [voicePlayer, messages, extras.attachmentsByMessage],
  )
  const handleShowProgress = useCallback((id: string) => {
    setProgressOf(id)
  }, [])

  if (!room || !contextValue) {
    return (
      <div className='flex flex-1 flex-col items-center justify-center gap-3 bg-chat p-6 text-center text-muted-foreground'>
        {!isLoadingRoom && 'This room isn’t on this device. It may have been deleted, or you were taken out of it.'}
        {/* A phone shows no room list beside it, so this is the way back */}
        <Button variant='outline' className='md:hidden' asChild>
          <Link to='/w/$workspaceId' params={{ workspaceId: workspace.id }}>
            All rooms
          </Link>
        </Button>
      </div>
    )
  }

  const typing = typingUserIds(roomId).filter((typingId) => typingId !== userId)
  let subtitle = members.length === 1 ? '1 member' : `${members.length} members`
  if (isBroadcast) subtitle = `Only admins post · ${subtitle}`
  // A room that hides its members sends a member only its admins and themselves, so a count would mislead
  if (room.members_hidden && !canInRoom('room.add_member')) subtitle = 'Only admins post'
  const notes = [
    room.auto_delete_hours !== null && `Messages here delete themselves after ${durationOf(room.auto_delete_hours)}.`,
    room.delete_at &&
      `This room is deleted on ${new Date(room.delete_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}.`,
  ].filter(Boolean)
  const notSent = notSentOf(rejections).filter((message) => message.roomId === roomId)
  const notSaved = editsNotSavedOf(rejections).filter((edit) => messagesById.has(edit.messageId))
  const pinned = extras.pinned[pinIndex % Math.max(1, extras.pinned.length)]
  const viewed = viewing ? (extras.attachmentsByMessage.get(viewing.messageId) ?? []).filter(isMedia) : []
  const progressTodo = progressOf ? extras.tasksByMessage.get(progressOf) : undefined
  const bubbleProps = {
    onOpenMedia: handleOpenMedia,
    onPlayVoice: handlePlayVoice,
    onShowProgress: handleShowProgress,
  }

  // What Select offers in messageActionsOf, and only once it has reached the server
  const isSelectable = (message: MessageRow) =>
    Boolean(room.allow_forwarding) &&
    !message.deleted_at &&
    message.seq !== null &&
    !message.thread_id &&
    !extras.pollsByMessage.has(message.id) &&
    !extras.tasksByMessage.has(message.id) &&
    !extras.eventsByMessage.has(message.id)

  const dismiss = (rejectionId: string) => {
    dismissWriteRejection(db, rejectionId).catch(logFailure('dismiss the refused message'))
  }

  return (
    <RoomContext value={contextValue}>
      <div className='flex min-h-0 flex-1'>
        <DropZone
          className='flex min-w-0 flex-1 flex-col bg-chat'
          isInert={isPhone && Boolean(panel)}
          onDrop={(files) => {
            composer.current?.addFiles(files)
          }}
        >
          {selectedIds ? (
            <SelectionBar
              count={selectedIds.length}
              onCancel={() => {
                setSelectedIds(null)
              }}
              onForward={() => {
                setForwardingSelected(true)
              }}
            />
          ) : (
            <header className='flex h-15 shrink-0 items-center gap-3 border-b bg-background px-2 md:px-4'>
              <Button variant='ghost' size='icon' className='-mr-2 shrink-0 md:hidden' asChild>
                <Link to='/w/$workspaceId' params={{ workspaceId: workspace.id }} aria-label='All rooms'>
                  <ChevronLeft />
                </Link>
              </Button>
              <InitialsAvatar name={room.name} className='size-9 text-xs' />
              <div className='min-w-0 flex-1'>
                <h1 className='flex items-center gap-1.5 font-semibold' title={room.name}>
                  <span className='truncate'>{room.name}</span>
                  {isBroadcast && (
                    <Megaphone aria-label='Only admins post' className='size-3.5 shrink-0 text-muted-foreground' />
                  )}
                </h1>
                <p className={cn('truncate text-xs', typing.length > 0 ? 'text-primary' : 'text-muted-foreground')}>
                  {typing.length > 0
                    ? `${typing.map((typingId) => nameOf(typingId).split(' ')[0]).join(', ')} ${typing.length === 1 ? 'is' : 'are'} typing…`
                    : subtitle}
                </p>
              </div>
              <Button variant='ghost' size='icon' aria-label={`Search ${room.name}`} asChild>
                <Link to='/w/$workspaceId/search' params={{ workspaceId: workspace.id }} search={{ room: roomId }}>
                  <Search />
                </Link>
              </Button>
              <Button
                variant={panel?.kind === 'details' ? 'secondary' : 'ghost'}
                size='icon'
                aria-label='Room details'
                aria-pressed={panel?.kind === 'details'}
                onClick={() => {
                  setPanel(panel?.kind === 'details' ? null : { kind: 'details' })
                }}
              >
                <PanelRight />
              </Button>
            </header>
          )}

          {pinned && (
            <button
              type='button'
              data-testid='room-pinned-bar'
              className='flex shrink-0 items-center gap-3 border-b bg-background px-4 py-2 text-left hover:bg-muted'
              onClick={() => {
                jumpTo(pinned.id)
                setPinIndex((index) => index + 1)
              }}
            >
              <Pin className='size-4 shrink-0 text-primary' />
              <span className='flex min-w-0 flex-col'>
                <span className='text-xs font-semibold text-primary'>
                  Pinned
                  {extras.pinned.length > 1 && ` ${(pinIndex % extras.pinned.length) + 1} of ${extras.pinned.length}`}
                </span>
                <span className='truncate'>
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
                </span>
              </span>
            </button>
          )}

          <div className='relative flex min-h-0 flex-1 flex-col'>
            {/* Reversed, so the list starts at the newest and older pages come in above without moving it */}
            <div
              ref={list}
              data-testid='room-messages'
              className='flex min-h-0 flex-1 flex-col-reverse overflow-y-auto'
              onScroll={(event) => {
                setScrolledUp(event.currentTarget.scrollTop < -SHOW_NEWEST_PX)
              }}
            >
              {/* Room under the newest message for the mentions button, so it never covers it */}
              <div
                className={cn(
                  'mx-auto flex w-full max-w-190 flex-col pt-4',
                  unreadMentions.length > 0 ? 'pb-14' : 'pb-2',
                )}
              >
                <div ref={olderEdge} />
                {hasOlder && <p className='py-2 text-center text-xs text-muted-foreground'>Loading older messages…</p>}
                {!hasOlder &&
                  notes.map((note) => (
                    <p key={String(note)} className='px-4 py-1 text-center text-xs text-muted-foreground'>
                      {note}
                    </p>
                  ))}
                {error && (
                  <p className='px-4 py-6 text-center text-destructive'>
                    The messages couldn’t be read: {error.message}
                  </p>
                )}
                {!error && !isLoading && !hasOlder && timeline.length === 0 && (
                  <p className='px-4 py-6 text-center text-muted-foreground'>No messages yet. Say hello.</p>
                )}
                {timeline.map((item) => {
                  if (item.type === 'day') {
                    return (
                      <div key={item.key} className='flex justify-center py-3'>
                        <span className='rounded-full bg-background px-3 py-1 text-xs font-medium text-muted-foreground shadow-xs'>
                          {item.label}
                        </span>
                      </div>
                    )
                  }
                  if (item.type === 'unread') {
                    return (
                      <div
                        key={item.key}
                        data-unread-line
                        data-testid='room-new-messages'
                        className='flex scroll-mt-4 items-center gap-3 px-4 py-2 text-xs font-semibold text-primary'
                      >
                        <span className='h-px flex-1 bg-primary/40' />
                        New messages
                        <span className='h-px flex-1 bg-primary/40' />
                      </div>
                    )
                  }
                  if (item.type === 'event') {
                    return (
                      <p key={item.key} className='px-4 py-1 text-center text-xs text-muted-foreground'>
                        {nameOf(item.event.user_id)}{' '}
                        {item.event.type === RoomEventType.memberJoined ? 'joined' : 'left'}
                      </p>
                    )
                  }
                  const { message } = item
                  const bubble = (
                    <MessageBubble
                      key={item.key}
                      message={message}
                      isFirstInRun={item.isFirstInRun}
                      isLastInRun={item.isLastInRun}
                      repliedTo={
                        message.reply_to_message_id ? messagesById.get(message.reply_to_message_id) : undefined
                      }
                      {...bubbleProps}
                    />
                  )
                  if (!selectedIds) return bubble
                  const isSelected = selectedIds.includes(message.id)
                  return (
                    <label
                      key={item.key}
                      className='flex cursor-pointer items-center gap-1 pl-3 has-disabled:cursor-default'
                    >
                      <Checkbox
                        aria-label={`${nameOf(message.author_user_id)}: ${lineOf(message, nameOf)}`}
                        checked={isSelected}
                        // A ticked message stays untickable, though it was deleted or forwarding was turned off since
                        disabled={!isSelected && (!isSelectable(message) || selectedIds.length >= FORWARD_MESSAGES_MAX)}
                        className={cn(!isSelected && !isSelectable(message) && 'invisible')}
                        onCheckedChange={() => {
                          setSelectedIds((current) =>
                            current?.includes(message.id)
                              ? current.filter((selectedId) => selectedId !== message.id)
                              : [...(current ?? []), message.id],
                          )
                        }}
                      />
                      {/* What's in the bubble, such as its toolbar and links, waits until picking ends */}
                      <div inert className='min-w-0 flex-1'>
                        {bubble}
                      </div>
                    </label>
                  )
                })}

                {notSaved.map((edit) => (
                  <div
                    key={edit.rejectionId}
                    data-testid='room-not-saved'
                    className='flex flex-col items-end gap-1 px-4 pt-2'
                  >
                    <div className='max-w-[min(75%,36rem)] rounded-[14px] border border-destructive bg-background px-3 py-2'>
                      <p className='break-words whitespace-pre-wrap'>{toEditableText(edit.text, nameOf)}</p>
                      <p className='mt-1 text-xs text-destructive'>Your change wasn’t saved. {edit.reason}</p>
                    </div>
                    <div className='flex gap-3 text-xs font-medium'>
                      <button
                        type='button'
                        className='text-primary hover:underline'
                        onClick={() => {
                          void navigator.clipboard.writeText(toEditableText(edit.text, nameOf))
                          toast.success('Copied.')
                        }}
                      >
                        Copy
                      </button>
                      <button
                        type='button'
                        className='text-muted-foreground hover:underline'
                        aria-label='Delete the change that was not saved'
                        onClick={() => {
                          dismiss(edit.rejectionId)
                        }}
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                ))}
                {notSent.map((message) => (
                  <div
                    key={message.rejectionId}
                    data-testid='room-not-sent'
                    className='flex flex-col items-end gap-1 px-4 pt-2'
                  >
                    <div className='max-w-[min(75%,36rem)] rounded-[14px] border border-destructive bg-background px-3 py-2'>
                      <p className='break-words whitespace-pre-wrap'>{toEditableText(message.text, nameOf)}</p>
                      <p className='mt-1 text-xs text-destructive'>Not sent. {message.reason}</p>
                    </div>
                    <div className='flex gap-3 text-xs font-medium'>
                      <button
                        type='button'
                        className='text-primary hover:underline'
                        onClick={() => {
                          void navigator.clipboard.writeText(toEditableText(message.text, nameOf))
                          toast.success('Copied.')
                        }}
                      >
                        Copy
                      </button>
                      {canPost && (
                        <button
                          type='button'
                          className='text-primary hover:underline'
                          onClick={() => {
                            // Dismissed first, so a second click finds nothing to send again
                            dismiss(message.rejectionId)
                            postMessage(db, {
                              roomId,
                              workspaceId: workspace.id,
                              userId,
                              content: message.text,
                              replyToMessageId: message.replyToMessageId,
                            }).catch(logFailure('write the message again'))
                          }}
                        >
                          Try again
                        </button>
                      )}
                      <button
                        type='button'
                        className='text-muted-foreground hover:underline'
                        aria-label='Delete the unsent message'
                        onClick={() => {
                          dismiss(message.rejectionId)
                        }}
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className='pointer-events-none absolute inset-x-0 bottom-3 flex justify-center gap-2'>
              {unreadMentions.length > 0 && (
                <Button
                  variant='outline'
                  size='sm'
                  data-testid='room-jump-mentions'
                  className='pointer-events-auto rounded-full shadow-md'
                  onClick={() => {
                    const next = unreadMentions[mentionIndex % unreadMentions.length]
                    if (next) jumpTo(next.id)
                    setMentionIndex((index) => index + 1)
                  }}
                >
                  <AtSign />
                  {unreadMentions.length === 1 ? '1 mention' : `${unreadMentions.length} mentions`}
                </Button>
              )}
              {isScrolledUp && (
                <Button
                  variant='outline'
                  size='sm'
                  className='pointer-events-auto rounded-full shadow-md'
                  onClick={() => {
                    list.current?.scrollTo({ top: 0, behavior: 'smooth' })
                  }}
                >
                  <ArrowDown />
                  Newest
                </Button>
              )}
            </div>
          </div>

          <div className='mx-auto w-full max-w-190'>
            <Composer ref={composer} messages={messages} placeholder={`Message ${room.name}`} />
          </div>
        </DropZone>

        {panel && (
          <aside
            ref={panelRef}
            tabIndex={-1}
            aria-label={panel.kind === 'thread' ? 'Thread' : 'Room details'}
            className='flex shrink-0 flex-col bg-background outline-none max-md:fixed max-md:inset-0 max-md:z-40 md:w-96 md:border-l'
          >
            {panel.kind === 'thread' && (
              <ThreadPanel
                key={`${panel.rootId}:${panel.threadUserId ?? ''}`}
                rootId={panel.rootId}
                threadUserId={panel.threadUserId}
                {...bubbleProps}
              />
            )}
            {panel.kind === 'details' && <RoomDetails />}
          </aside>
        )}
      </div>

      {sheet?.kind === 'forward' && (
        <ForwardDialog
          messageIds={[sheet.message.id]}
          workspaceId={workspace.id}
          onClose={() => {
            setSheet(null)
          }}
        />
      )}
      {isForwardingSelected && selectedIds && (
        <ForwardDialog
          // Oldest first, as each room gets them in this order
          messageIds={selectedIds
            .flatMap((selectedId) => messagesById.get(selectedId) ?? [])
            .sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0))
            .map((message) => message.id)}
          workspaceId={workspace.id}
          onClose={() => {
            setForwardingSelected(false)
          }}
          onForwarded={() => {
            setSelectedIds(null)
          }}
        />
      )}
      {sheet?.kind === 'task' && (
        <TaskDialog
          quoting={{
            messageId: sheet.message.id,
            name: nameOf(sheet.message.author_user_id),
            text: lineOf(sheet.message, nameOf),
          }}
          onClose={() => {
            setSheet(null)
          }}
        />
      )}
      {sheet?.kind === 'report' && (
        <ReportDialog
          messageId={sheet.message.id}
          onClose={() => {
            setSheet(null)
          }}
        />
      )}
      {sheet?.kind === 'remind' && (
        <RemindDialog
          messageId={sheet.message.id}
          roomId={roomId}
          userId={userId}
          remindAt={extras.savedByMessage.get(sheet.message.id)?.remind_at ?? null}
          onClose={() => {
            setSheet(null)
          }}
        />
      )}
      {sheet?.kind === 'info' && (
        <MessageInfoDialog
          key={sheet.message.id}
          messageId={sheet.message.id}
          authorUserId={sheet.message.author_user_id}
          seq={messagesById.get(sheet.message.id)?.seq ?? sheet.message.seq}
          acknowledgedUserIds={
            findMentions(sheet.message.content).important
              ? (extras.acknowledgedByMessage.get(sheet.message.id) ?? []).map((row) => row.user_id)
              : null
          }
          onClose={() => {
            setSheet(null)
          }}
        />
      )}
      {viewing && viewed.length > 0 && (
        <MediaViewer
          media={viewed}
          startIndex={viewing.index}
          senderNameOf={(attachment) => nameOf(attachment.author_user_id)}
          onClose={() => {
            setViewing(null)
          }}
        />
      )}
      {progressTodo && (
        <TaskProgressDialog
          todo={progressTodo}
          onClose={() => {
            setProgressOf(null)
          }}
        />
      )}
    </RoomContext>
  )
}

/**
 * A room as the phone draws it: bubbles in runs with day lines, a "New messages" line where the person stopped
 * reading, the pinned bar, and the composer, with a thread or the room's details beside it. It opens at what the
 * person hasn't read, as of when it opened, so the line stays put while they read.
 */
const RoomScreen = ({ roomId, messageId, threadUserId }: Props) => {
  const { me } = useWorkspace()
  const readSeqAtOpen = useReadSeqAtOpen({ userId: me.user.id, roomId })

  if (readSeqAtOpen === null) return <div className='flex-1 bg-chat' />

  return (
    <VoicePlayerProvider>
      <Room roomId={roomId} messageId={messageId} threadUserId={threadUserId} readSeqAtOpen={readSeqAtOpen} />
    </VoicePlayerProvider>
  )
}

export default RoomScreen
