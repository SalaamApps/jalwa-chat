import colorOfPerson from '@jalwa/client/colorOfPerson'
import type { FileSearchRow } from '@jalwa/client/fileSearch'
import { formatDuration, formatSize } from '@jalwa/client/fileSizes'
import formatListTime from '@jalwa/client/formatListTime'
import { MATCH_END, MATCH_START, type MessageSearchRow } from '@jalwa/client/messageSearch'
import type { SavedMessageRow } from '@jalwa/client/queries/selectSavedMessages'
import resultTextOf from '@jalwa/client/resultTextOf'
import type { SearchItem, SearchKind } from '@jalwa/client/searchItemsOf'
import { markWords, wordsIn } from '@jalwa/client/searchWords'
import type taskSummaryOf from '@jalwa/client/taskSummaryOf'
import { AttachmentKind } from '@jalwa/shared/messages'
import { AlarmClock, Bookmark, FileText, ListTodo, Mic, Play } from 'lucide-react'
import type { ReactNode } from 'react'

import InitialsAvatar from '../components/InitialsAvatar.tsx'
import { Button } from '../components/ui/button.tsx'
import useFileUrl from '../room/useFileUrl.ts'
import MarkedText from './MarkedText.tsx'

// Where a result is: its room, and the message to open it at
export type Place = { roomId: string; messageId: string }

type Props = {
  items: SearchItem[]
  // As typed, for marking them in names
  words: string
  userId: string
  // The colour of each room's first label, for its avatar
  colorOfRoom: (roomId: string) => string | null
  savedByMessage: Map<string, SavedMessageRow>
  taskSummaries: Map<string, ReturnType<typeof taskSummaryOf>>
  now: Date
  nameOf: (userId: string | null) => string
  onOpenRoom: (roomId: string) => void
  onOpenPerson: (userId: string) => void
  onOpenMessage: (place: Place) => void
  onSeeAll: (kind: SearchKind) => void
}

const placeOf = (file: FileSearchRow): Place => ({ roomId: file.room_id, messageId: file.message_id })

// Marked text without its markers, for a screen reader
const plainOf = (text: string) => text.replaceAll(MATCH_START, '').replaceAll(MATCH_END, '')

const Row = ({
  label,
  avatar,
  children,
  onClick,
}: {
  label: string
  avatar: ReactNode
  children: ReactNode
  onClick: () => void
}) => (
  <li>
    <button
      type='button'
      aria-label={label}
      className='flex w-full items-start gap-3 rounded-lg px-3 py-2 text-left hover:bg-muted focus-visible:bg-muted'
      onClick={onClick}
    >
      {avatar}
      <span className='flex min-w-0 flex-1 flex-col gap-0.5'>{children}</span>
    </button>
  </li>
)

const Photo = ({ file, onOpen }: { file: FileSearchRow; onOpen: () => void }) => {
  const { url, retry } = useFileUrl(file.stored_file_id)

  return (
    <button
      type='button'
      aria-label={`Open ${file.name} in ${file.room_name ?? 'its room'}`}
      className='relative aspect-square overflow-hidden rounded-md bg-muted'
      onClick={onOpen}
    >
      {url && file.kind === AttachmentKind.image && (
        <img className='size-full object-cover' src={url} alt='' loading='lazy' onError={retry} />
      )}
      {url && file.kind === AttachmentKind.video && (
        <video className='size-full object-cover' src={url} preload='metadata' muted />
      )}
      {file.kind === AttachmentKind.video && (
        <Play className='absolute inset-0 m-auto size-6 fill-white text-white drop-shadow' />
      )}
    </button>
  )
}

/**
 * A search's results as the phone lists them: rooms, people, tasks, messages with their matched words in bold, photos
 * as a grid and other files, under a heading for each kind with See all.
 */
const SearchResultList = ({
  items,
  words,
  userId,
  colorOfRoom,
  savedByMessage,
  taskSummaries,
  now,
  nameOf,
  onOpenRoom,
  onOpenPerson,
  onOpenMessage,
  onSeeAll,
}: Props) => {
  const typed = wordsIn(words)
  const timeOf = (row: { created_at: string | null }) =>
    row.created_at ? formatListTime(new Date(row.created_at), now) : ''
  const whoOf = (authorId: string | null) => (authorId === userId ? 'You' : nameOf(authorId))

  const renderMessage = (message: MessageSearchRow) => {
    const room = message.room_name ?? 'A room'
    const text = resultTextOf(message, typed, nameOf)
    const who = whoOf(message.author_user_id)
    const task = message.has_task ? (taskSummaries.get(message.id)?.text ?? 'Task') : null
    const saved = savedByMessage.get(message.id)
    return (
      <Row
        key={message.id}
        label={`${room}, ${who}: ${plainOf(text)}`}
        avatar={<InitialsAvatar name={room} color={colorOfRoom(message.room_id)} className='size-9 text-xs' />}
        onClick={() => {
          onOpenMessage({ roomId: message.room_id, messageId: message.id })
        }}
      >
        <span className='flex items-center gap-2'>
          <span className='min-w-0 flex-1 truncate text-sm font-medium'>{room}</span>
          {saved?.remind_at && <AlarmClock aria-label='Reminder set' className='size-3.5 text-muted-foreground' />}
          {saved && !saved.remind_at && <Bookmark aria-label='Saved' className='size-3.5 text-muted-foreground' />}
          <span className='shrink-0 text-xs text-muted-foreground'>{timeOf(message)}</span>
        </span>
        <span className='line-clamp-2 text-sm text-muted-foreground'>
          <span className='text-foreground'>{who.split(' ')[0]}: </span>
          <MarkedText text={text} />
        </span>
        {task && (
          <span className='flex items-center gap-1 text-xs text-primary'>
            <ListTodo className='size-3.5' />
            {task}
          </span>
        )}
      </Row>
    )
  }

  const renderFile = (file: FileSearchRow) => {
    const isVoice = file.kind === AttachmentKind.audio
    const name = isVoice ? `Voice note · ${formatDuration(file.duration_ms ?? 0)}` : markWords(file.name, typed)
    const size = !isVoice && file.size_bytes !== null && formatSize(file.size_bytes)
    const about = [`${whoOf(file.author_user_id)} in ${file.room_name ?? 'a room'}`, size].filter(Boolean).join(' · ')
    const Icon = isVoice ? Mic : FileText
    return (
      <Row
        key={file.id}
        label={`${isVoice ? 'Voice note' : file.name}, ${about}`}
        avatar={
          <span className='flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary'>
            <Icon className='size-4.5' />
          </span>
        }
        onClick={() => {
          onOpenMessage(placeOf(file))
        }}
      >
        <span className='flex items-center gap-2'>
          <span className='min-w-0 flex-1 truncate text-sm font-medium'>
            <MarkedText text={name} />
          </span>
          <span className='shrink-0 text-xs text-muted-foreground'>{timeOf(file)}</span>
        </span>
        <span className='truncate text-xs text-muted-foreground'>{about}</span>
      </Row>
    )
  }

  const renderItem = (item: SearchItem) => {
    if (item.type === 'header') {
      return (
        <li key={item.key} className='mt-4 flex items-center gap-2 px-3 pb-1 first:mt-0'>
          <h2 className='text-sm font-semibold'>{item.title}</h2>
          <span className='text-xs text-muted-foreground'>{item.count}</span>
          {item.hasMore && (
            <Button
              variant='link'
              size='sm'
              className='ml-auto h-auto p-0'
              onClick={() => {
                onSeeAll(item.kind)
              }}
            >
              See all
            </Button>
          )}
        </li>
      )
    }
    if (item.type === 'room') {
      return (
        <Row
          key={item.key}
          label={item.room.name}
          avatar={
            <InitialsAvatar name={item.room.name} color={colorOfRoom(item.room.room_id)} className='size-9 text-xs' />
          }
          onClick={() => {
            onOpenRoom(item.room.room_id)
          }}
        >
          <span className='truncate text-sm font-medium'>
            <MarkedText text={markWords(item.room.name, typed)} />
          </span>
          {Boolean(item.room.hidden) && <span className='text-xs text-muted-foreground'>Hidden from your list</span>}
        </Row>
      )
    }
    if (item.type === 'person') {
      return (
        <Row
          key={item.key}
          label={`${item.name}, see what they sent`}
          avatar={<InitialsAvatar name={item.name} color={colorOfPerson(item.userId)} className='size-9 text-xs' />}
          onClick={() => {
            onOpenPerson(item.userId)
          }}
        >
          <span className='truncate text-sm font-medium'>
            <MarkedText text={markWords(item.name, typed)} />
          </span>
          <span className='text-xs text-muted-foreground'>See what they sent</span>
        </Row>
      )
    }
    if (item.type === 'message') return renderMessage(item.message)
    if (item.type === 'file') return renderFile(item.file)
    return (
      <li key={item.key} className='grid max-w-lg grid-cols-3 gap-1 px-3 py-0.5'>
        {item.files.map((file) => (
          <Photo
            key={file.id}
            file={file}
            onOpen={() => {
              onOpenMessage(placeOf(file))
            }}
          />
        ))}
      </li>
    )
  }

  return <ul className='flex flex-col'>{items.map(renderItem)}</ul>
}

export default SearchResultList
