import { formatClock } from '@jalwa/client/dateTime'
import colorOfPerson from '@jalwa/client/colorOfPerson'
import deletedLineOf from '@jalwa/client/deletedLineOf'
import messageActionsOf, { type MessageActionId } from '@jalwa/client/messageActionsOf'
import type { AttachmentRow } from '@jalwa/client/queries/selectRoomAttachments'
import type { MessageRow } from '@jalwa/client/queries/selectRoomMessages'
import tickOf, { NO_RECEIPTS, type Tick } from '@jalwa/client/tickOf'
import { timeOf } from '@jalwa/client/timelineOf'
import setReaction from '@jalwa/client/writes/setReaction'
import useClientDatabase from '@jalwa/hooks/useClientDatabase'
import { findMentions } from '@jalwa/shared/mentions'
import { RoomRole } from '@jalwa/shared/roles'
import { RoomPostPermission } from '@jalwa/shared/rooms'
import { cn } from 'cn'
import {
  Bookmark,
  Check,
  CheckCheck,
  Clock,
  Ellipsis,
  Forward,
  MessageSquareReply,
  MessagesSquare,
  Pin,
  Reply,
  SmilePlus,
  Timer,
} from 'lucide-react'
import { Fragment, type MouseEvent, memo, useState } from 'react'

import InitialsAvatar from '../components/InitialsAvatar.tsx'
import { Button } from '../components/ui/button.tsx'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '../components/ui/dropdown-menu.tsx'
import { Tooltip, TooltipContent, TooltipTrigger } from '../components/ui/tooltip.tsx'
import readableColorOf from '../components/readableColorOf.ts'
import formatTime from '../data/formatTime.ts'
import lineOf from './lineOf.ts'
import MessageAttachments from './MessageAttachments.tsx'
import MessageText from './MessageText.tsx'
import PersonPopover from './PersonPopover.tsx'
import AcknowledgeCard from './AcknowledgeCard.tsx'
import EventCard from './EventCard.tsx'
import PollCard from './PollCard.tsx'
import { useRoom } from './RoomContext.tsx'
import TaskCard from './TaskCard.tsx'

type Props = {
  message: MessageRow
  isFirstInRun: boolean
  isLastInRun: boolean
  // Shown in a thread, where replies go to the thread and quoting is the room's
  isInThread?: boolean
  repliedTo?: MessageRow
  onOpenMedia: (message: MessageRow, index: number) => void
  onPlayVoice: (attachment: AttachmentRow) => void
  onShowProgress: (messageId: string) => void
}

// Actions that go below a line in the menu, apart from the everyday ones
const SET_APART = new Set<MessageActionId>(['report', 'hide', 'delete'])

const timeLabelOf = (message: MessageRow) => formatClock(timeOf(message))

const TICK_LABELS: Record<Tick, string> = {
  pending: 'Sending',
  sent: 'Sent',
  delivered: 'Delivered to everyone',
  seen: 'Read by some',
  read: 'Read by everyone',
}

const TickIcon = ({ tick }: { tick: Tick }) => {
  const label = TICK_LABELS[tick]
  if (tick === 'pending') return <Clock aria-label={label} className='size-3.5' />
  if (tick === 'sent') return <Check aria-label={label} className='size-3.5' />
  // Faint until someone reads it
  return (
    <CheckCheck
      aria-label={label}
      className={cn('size-3.5', tick === 'delivered' && 'opacity-50', tick === 'read' && 'text-sky-200')}
    />
  )
}

/**
 * One message as a bubble, as the phone draws it: others' on the left in white with their name in their colour at the
 * top of a run and their avatar at its foot, the person's own on the right in the accent with its ticks. A toolbar
 * over it on hover reacts, replies and opens its menu, which offers only what the person may do.
 */
const MessageBubble = ({
  message,
  isFirstInRun,
  isLastInRun,
  isInThread = false,
  repliedTo,
  onOpenMedia,
  onPlayVoice,
  onShowProgress,
}: Props) => {
  const db = useClientDatabase()
  const {
    room,
    membersById,
    userId,
    nameOf,
    extras,
    receiptSeqs,
    canInRoom,
    canPost,
    canDeleteOwn,
    highlightedId,
    jumpTo,
    onAction,
    onHashtag,
    setPanel,
  } = useRoom()
  const [isMenuOpen, setMenuOpen] = useState(false)
  const [isHiddenShown, setHiddenShown] = useState(false)

  const authorId = message.author_user_id
  const isMine = authorId === userId
  const isDeleted = Boolean(message.deleted_at)
  const isImportant = findMentions(message.content).important
  const attachments = extras.attachmentsByMessage.get(message.id) ?? []
  const poll = extras.pollsByMessage.get(message.id)
  const todo = extras.tasksByMessage.get(message.id)
  const event = extras.eventsByMessage.get(message.id)
  const forward = extras.forwardsByMessage.get(message.id)
  const saved = extras.savedByMessage.get(message.id)
  const isPinned = extras.pinnedIds.has(message.id)
  const reactions = extras.reactionsByMessage.get(message.id) ?? []
  const canReact = canInRoom('message.react') && !isDeleted
  // The room's own thread, not a task's private ones
  const threadReplies = (extras.threadCountsByRoot.get(message.id) ?? [])
    .filter((row) => row.thread_user_id === null)
    .reduce((total, row) => total + row.replies, 0)
  // Receipts say how far people read the room, not a thread, so a reply in one only shows it went
  const tick = isMine ? tickOf(message.seq, message.thread_id ? NO_RECEIPTS : receiptSeqs) : null
  // One's own message is the accent colour once the server has it. Until then it's grey with a dashed edge, so it's
  // never taken for sent, and its text stays as readable as any other
  const isAccent = isMine && tick !== 'pending'
  const author = authorId ? membersById.get(authorId) : undefined

  const actions = isDeleted
    ? []
    : messageActionsOf({
        isMine,
        hasText: message.content !== '',
        isPollTaskOrEvent: Boolean(poll ?? todo ?? event),
        isForward: Boolean(forward),
        isPinned,
        isSaved: saved?.remind_at === null,
        hasReminder: Boolean(saved?.remind_at),
        canPost,
        canMakeTask: canInRoom('todo.create'),
        canPin: canInRoom('message.pin'),
        seesReceipts: room.post_permission !== RoomPostPermission.admins || canPost,
        canDeleteAny: canInRoom('message.delete_any'),
        canDeleteOwn,
        allowsForwarding: Boolean(room.allow_forwarding),
        isInThread: isInThread || Boolean(message.thread_id),
        // The server refuses hiding someone who runs the room or workspace
        isAuthorAdmin: author?.role === RoomRole.admin || Boolean(author?.runs_workspace),
      })
  const hasAction = (id: MessageActionId) => actions.some((action) => action.id === id)

  const byEmoji = new Map<string, { count: number; isMine: boolean; names: string[] }>()
  for (const reaction of reactions) {
    const entry = byEmoji.get(reaction.emoji) ?? { count: 0, isMine: false, names: [] }
    byEmoji.set(reaction.emoji, {
      count: entry.count + 1,
      isMine: entry.isMine || reaction.user_id === userId,
      names: [...entry.names, reaction.user_id === userId ? 'You' : nameOf(reaction.user_id)],
    })
  }

  // Choosing the reaction the person already gave takes it away; another replaces theirs
  const handleReact = (emoji: string) => {
    const mine = reactions.find((reaction) => reaction.user_id === userId)
    setReaction(db, {
      messageId: message.id,
      roomId: room.room_id,
      workspaceId: room.workspace_id,
      userId,
      emoji: mine?.emoji === emoji ? null : emoji,
    }).catch((error: unknown) => {
      console.error('[ROOM] Could not react', error)
    })
  }

  const handleContextMenu = (event: MouseEvent) => {
    if (actions.length === 0 || window.getSelection()?.toString()) return
    event.preventDefault()
    setMenuOpen(true)
  }

  if (extras.hiddenUserIds.has(authorId) && !isHiddenShown) {
    return (
      <p className='px-12 py-1 text-xs text-muted-foreground'>
        A message from someone you hid.{' '}
        <button
          type='button'
          className='font-medium text-primary hover:underline'
          onClick={() => {
            setHiddenShown(true)
          }}
        >
          Show it
        </button>
      </p>
    )
  }

  const color = colorOfPerson(authorId)

  return (
    <div
      id={isInThread ? undefined : `message-${message.id}`}
      data-testid='message'
      className={cn(
        'group/message relative flex items-end gap-2 px-4',
        isMine && 'flex-row-reverse',
        isFirstInRun ? 'pt-2' : 'pt-0.5',
      )}
      onContextMenu={handleContextMenu}
    >
      {!isMine && (
        <div className='w-8 shrink-0'>
          {isLastInRun && (
            <PersonPopover userId={authorId} label={`About ${nameOf(authorId)}`}>
              <InitialsAvatar name={nameOf(authorId)} color={color} className='size-8 text-xs' />
            </PersonPopover>
          )}
        </div>
      )}

      <div className={cn('flex max-w-[min(75%,36rem)] min-w-0 flex-col', isMine ? 'items-end' : 'items-start')}>
        <div
          className={cn(
            'relative flex flex-col gap-1.5 px-3 py-2 shadow-xs transition-shadow',
            isAccent && 'bg-primary text-primary-foreground [--mention:currentColor]',
            !isMine && 'bg-bubble [--mention:var(--primary)]',
            isMine &&
              !isAccent &&
              'border border-dashed border-muted-foreground/60 bg-muted [--mention:var(--primary)]',
            isFirstInRun && isMine && 'rounded-[14px_4px_14px_14px]',
            isFirstInRun && !isMine && 'rounded-[4px_14px_14px_14px]',
            !isFirstInRun && 'rounded-[14px]',
            highlightedId === message.id && 'ring-2 ring-amber-400',
          )}
        >
          {!isMine && isFirstInRun && (
            <PersonPopover userId={authorId} label={`About ${nameOf(authorId)}`}>
              <span className='text-xs font-semibold hover:underline' style={{ color: readableColorOf(color) }}>
                {nameOf(authorId)}
              </span>
            </PersonPopover>
          )}
          {forward && (
            <p className='flex items-center gap-1 text-xs italic opacity-90'>
              <Forward className='size-3.5' />
              Forwarded from {forward.original_author_name ?? 'someone'}
            </p>
          )}
          {repliedTo && (
            <button
              type='button'
              className={cn(
                'flex flex-col rounded-md border-l-[3px] px-2 py-1 text-left text-xs',
                isAccent ? 'border-white/70 bg-white/15' : 'bg-muted',
              )}
              style={isAccent ? undefined : { borderColor: colorOfPerson(repliedTo.author_user_id) }}
              onClick={() => {
                jumpTo(repliedTo.id)
              }}
            >
              <span
                className='font-semibold'
                style={isAccent ? undefined : { color: readableColorOf(colorOfPerson(repliedTo.author_user_id)) }}
              >
                {repliedTo.author_user_id === userId ? 'You' : nameOf(repliedTo.author_user_id)}
              </span>
              <span className='line-clamp-2 opacity-80'>{lineOf(repliedTo, nameOf)}</span>
            </button>
          )}

          {isDeleted ? (
            <p className='italic opacity-75'>{deletedLineOf(message, { userId, nameOf })}.</p>
          ) : (
            <>
              {attachments.length > 0 && (
                <MessageAttachments
                  attachments={attachments}
                  isMine={isAccent}
                  isUnheard={extras.unheardMessageIds.has(message.id)}
                  onOpenMedia={(index) => {
                    onOpenMedia(message, index)
                  }}
                  onPlayVoice={onPlayVoice}
                />
              )}
              {poll && <PollCard poll={poll} authorUserId={authorId} isMine={isAccent} />}
              {event && <EventCard event={event} isMine={isAccent} />}
              {todo && (
                <TaskCard
                  todo={todo}
                  isMine={isAccent}
                  onShowProgress={() => {
                    onShowProgress(message.id)
                  }}
                />
              )}
              {message.content && !poll && (
                <MessageText
                  className='leading-relaxed'
                  content={message.content}
                  nameOf={nameOf}
                  onHashtag={onHashtag}
                />
              )}
              {isImportant && !todo && !message.thread_id && <AcknowledgeCard message={message} />}
            </>
          )}

          <p
            className={cn(
              'flex items-center justify-end gap-1 self-end text-[11px] leading-none',
              isAccent ? 'text-primary-foreground/90' : 'text-muted-foreground',
            )}
          >
            {isPinned && <Pin aria-label='Pinned' className='size-3' />}
            {saved && (
              <Bookmark
                aria-label={saved.remind_at ? `Reminder ${formatTime(saved.remind_at)}` : 'Saved'}
                className='size-3'
              />
            )}
            {message.expires_at && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Timer aria-label={`Goes ${formatTime(message.expires_at)}`} className='size-3' />
                </TooltipTrigger>
                <TooltipContent>Goes {formatTime(message.expires_at)}</TooltipContent>
              </Tooltip>
            )}
            {message.edited_at && !isDeleted && <span>edited</span>}
            <time
              dateTime={timeOf(message).toISOString()}
              title={formatTime(message.created_at ?? message.client_created_at)}
            >
              {timeLabelOf(message)}
            </time>
            {tick && <TickIcon tick={tick} />}
          </p>
        </div>

        {byEmoji.size > 0 && (
          <div className={cn('-mt-1 flex flex-wrap gap-1 px-1', isMine && 'justify-end')}>
            {[...byEmoji].map(([emoji, entry]) => (
              <Tooltip key={emoji}>
                <TooltipTrigger asChild>
                  <button
                    type='button'
                    aria-pressed={entry.isMine}
                    disabled={!canReact}
                    className={cn(
                      'flex items-center gap-1 rounded-full border bg-background px-2 py-0.5 text-xs shadow-xs',
                      entry.isMine ? 'border-primary bg-primary/10' : 'enabled:hover:bg-muted',
                    )}
                    onClick={() => {
                      handleReact(emoji)
                    }}
                  >
                    <span>{emoji}</span>
                    <span className='tabular-nums'>{entry.count}</span>
                  </button>
                </TooltipTrigger>
                <TooltipContent>{entry.names.join(', ')}</TooltipContent>
              </Tooltip>
            ))}
          </div>
        )}

        {!isInThread && !message.thread_id && threadReplies > 0 && (
          <button
            type='button'
            className='mt-1 flex items-center gap-1 px-1 text-xs font-semibold text-primary hover:underline'
            onClick={() => {
              setPanel({ kind: 'thread', rootId: message.id, threadUserId: null })
            }}
          >
            <MessagesSquare className='size-3.5' />
            {threadReplies === 1 ? '1 reply' : `${threadReplies} replies`}
          </button>
        )}
      </div>

      {actions.length > 0 && (
        <div
          className={cn(
            'mb-1 flex items-center gap-0.5 rounded-lg border bg-popover p-0.5 opacity-0 shadow-sm transition-opacity group-hover/message:opacity-100 focus-within:opacity-100',
            isMenuOpen && 'opacity-100',
          )}
        >
          {canReact &&
            extras.quickReactions.slice(0, 3).map((emoji) => (
              <button
                key={emoji}
                type='button'
                aria-label={`React with ${emoji}`}
                className='flex size-7 items-center justify-center rounded-md hover:bg-muted'
                onClick={() => {
                  handleReact(emoji)
                }}
              >
                {emoji}
              </button>
            ))}
          {hasAction('quote') && (
            <Button
              variant='ghost'
              size='icon-sm'
              aria-label='Reply'
              onClick={() => {
                onAction('quote', message)
              }}
            >
              <Reply />
            </Button>
          )}
          {hasAction('thread') && (
            <Button
              variant='ghost'
              size='icon-sm'
              aria-label='Reply in thread'
              onClick={() => {
                onAction('thread', message)
              }}
            >
              <MessageSquareReply />
            </Button>
          )}
          <DropdownMenu open={isMenuOpen} onOpenChange={setMenuOpen}>
            <DropdownMenuTrigger asChild>
              <Button variant='ghost' size='icon-sm' aria-label='More actions'>
                <Ellipsis />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align={isMine ? 'end' : 'start'} className='w-52'>
              {canReact && extras.quickReactions.length > 3 && (
                // A group, as a menu holds only its items and groups of them; each reaction is an item, so arrows reach it
                <DropdownMenuGroup className='flex items-center gap-0.5 p-1'>
                  <SmilePlus aria-hidden className='mr-1 size-4 text-muted-foreground' />
                  {extras.quickReactions.slice(3).map((emoji) => (
                    <DropdownMenuItem
                      key={emoji}
                      aria-label={`React with ${emoji}`}
                      className='size-7 justify-center p-0'
                      onSelect={() => {
                        handleReact(emoji)
                      }}
                    >
                      {emoji}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuGroup>
              )}
              {actions.map((action, index) => (
                <Fragment key={action.id}>
                  {SET_APART.has(action.id) && !SET_APART.has(actions[index - 1]?.id ?? 'thread') && (
                    <DropdownMenuSeparator />
                  )}
                  <DropdownMenuItem
                    variant={action.isDestructive ? 'destructive' : 'default'}
                    onSelect={() => {
                      onAction(action.id, message)
                    }}
                  >
                    {action.label}
                  </DropdownMenuItem>
                </Fragment>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      )}
    </div>
  )
}

export default memo(MessageBubble)
