import type { AttachmentRow } from '@jalwa/client/queries/selectRoomAttachments'
import type { MessageRow } from '@jalwa/client/queries/selectRoomMessages'
import timelineOf from '@jalwa/client/timelineOf'
import useMarkRead from '@jalwa/hooks/useMarkRead'
import useThreadMessages from '@jalwa/hooks/useThreadMessages'
import { X } from 'lucide-react'
import { useMemo, useRef } from 'react'

import { Button } from '../components/ui/button.tsx'
import usePageVisible from './usePageVisible.ts'
import Composer, { type ComposerHandle } from './Composer.tsx'
import DropZone from './DropZone.tsx'
import MessageBubble from './MessageBubble.tsx'
import { useRoom } from './RoomContext.tsx'
import TaskThreadBar from './TaskThreadBar.tsx'

type Props = {
  rootId: string
  // Whose private task thread this is, or null for the room's own thread
  threadUserId: string | null
  onOpenMedia: (message: MessageRow, index: number) => void
  onPlayVoice: (attachment: AttachmentRow) => void
  onShowProgress: (messageId: string) => void
}

const newestSeqOf = (messages: MessageRow[]) => Math.max(0, ...messages.map((message) => message.seq ?? 0))

/**
 * A thread beside the room: its first message, the replies, and a composer of its own. A task's private thread has
 * the bar that hands the task in, or approves it, above its composer.
 */
const ThreadPanel = ({ rootId, threadUserId, onOpenMedia, onPlayVoice, onShowProgress }: Props) => {
  const { room, userId, nameOf, extras, setPanel } = useRoom()
  const composer = useRef<ComposerHandle>(null)
  const { root, replies, isLoading, error } = useThreadMessages({ threadId: rootId, threadUserId })
  // As in the room, a reply that arrives while the tab is hidden stays unread
  const isVisible = usePageVisible()
  useMarkRead({
    userId,
    roomId: room.room_id,
    threadId: rootId,
    threadUserId,
    newestSeq: isVisible ? newestSeqOf(replies) : 0,
  })
  const todo = threadUserId ? extras.tasksByMessage.get(rootId) : undefined
  const timeline = useMemo(() => timelineOf(replies, [], { userId, readSeq: 0, now: new Date() }), [replies, userId])

  const bubbleProps = { isInThread: true, onOpenMedia, onPlayVoice, onShowProgress }

  return (
    <DropZone
      className='flex min-h-0 flex-1 flex-col'
      onDrop={(files) => {
        composer.current?.addFiles(files)
      }}
    >
      <header className='flex h-15 shrink-0 items-center gap-2 border-b bg-background px-4'>
        <div className='min-w-0 flex-1'>
          <h2 className='truncate font-semibold'>
            {threadUserId ? `Task thread with ${nameOf(threadUserId)}` : 'Thread'}
          </h2>
          <p className='truncate text-xs text-muted-foreground'>{room.name}</p>
        </div>
        <Button
          variant='ghost'
          size='icon-sm'
          aria-label='Close the thread'
          onClick={() => {
            setPanel(null)
          }}
        >
          <X />
        </Button>
      </header>
      <div className='flex min-h-0 flex-1 flex-col-reverse overflow-y-auto bg-chat'>
        <div className='flex flex-col pb-3'>
          {root && <MessageBubble message={root} isFirstInRun isLastInRun {...bubbleProps} />}
          <div className='flex items-center gap-3 px-4 py-3 text-xs text-muted-foreground'>
            <span className='h-px flex-1 bg-border' />
            {error && <span className='text-destructive'>The thread couldn’t be read: {error.message}</span>}
            {!error && !isLoading && (replies.length === 1 ? '1 reply' : `${replies.length} replies`)}
            <span className='h-px flex-1 bg-border' />
          </div>
          {timeline.map((item) => {
            if (item.type === 'day') {
              return (
                <p key={item.key} className='self-center py-2 text-xs text-muted-foreground'>
                  {item.label}
                </p>
              )
            }
            if (item.type !== 'message') return null
            return (
              <MessageBubble
                key={item.key}
                message={item.message}
                isFirstInRun={item.isFirstInRun}
                isLastInRun={item.isLastInRun}
                {...bubbleProps}
              />
            )
          })}
        </div>
      </div>
      {todo && threadUserId && <TaskThreadBar todo={todo} personId={threadUserId} replies={replies} />}
      <div className='bg-chat'>
        <Composer
          key={`${rootId}/${threadUserId ?? ''}`}
          ref={composer}
          threadId={rootId}
          threadUserId={threadUserId}
          messages={replies}
          placeholder='Reply in the thread'
        />
      </div>
    </DropZone>
  )
}

export default ThreadPanel
