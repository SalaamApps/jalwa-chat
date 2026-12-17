import { formatDuration, formatSize } from '@jalwa/client/fileSizes'
import type { AttachmentRow } from '@jalwa/client/queries/selectRoomAttachments'
import { AttachmentKind } from '@jalwa/shared/messages'
import { cn } from 'cn'
import { FileText, Play } from 'lucide-react'

import useFileUrl, { openFile } from './useFileUrl.ts'
import VoiceNote from './VoiceNote.tsx'

type Props = {
  attachments: AttachmentRow[]
  isMine: boolean
  // Its voice notes reply to the person, who hasn't played them yet
  isUnheard?: boolean
  // Opens the viewer at one of the message's photos and videos
  onOpenMedia: (index: number) => void
  onPlayVoice: (attachment: AttachmentRow) => void
}

// How many tiles an album shows; the last says how many more there are
const ALBUM_TILES_MAX = 4

export const isMedia = (attachment: AttachmentRow) =>
  attachment.kind === AttachmentKind.image || attachment.kind === AttachmentKind.video

export const MediaTile = ({
  className,
  aspect,
  attachment,
  more,
  onOpen,
}: {
  className?: string
  // Width over height, for one shown alone
  aspect?: number
  attachment: AttachmentRow
  // How many photos and videos are past this tile, shown over it
  more: number
  onOpen: () => void
}) => {
  const { url, hasFailed, retry } = useFileUrl(attachment.stored_file_id)
  const isVideo = attachment.kind === AttachmentKind.video

  return (
    <button
      type='button'
      aria-label={`Open ${attachment.name}`}
      className={cn('relative block overflow-hidden rounded-lg bg-muted', className)}
      style={aspect ? { aspectRatio: aspect } : undefined}
      onClick={onOpen}
    >
      {url && !isVideo && (
        <img className='size-full object-cover' src={url} alt={attachment.name} loading='lazy' onError={retry} />
      )}
      {url && isVideo && <video className='size-full object-cover' src={url} preload='metadata' muted />}
      {hasFailed && (
        <span className='absolute inset-0 flex items-center justify-center p-2 text-xs text-muted-foreground'>
          Couldn’t load {attachment.name}
        </span>
      )}
      {isVideo && (
        <span className='absolute inset-0 flex items-center justify-center'>
          <span className='flex items-center gap-1 rounded-full bg-black/55 px-2.5 py-1 text-xs text-white'>
            <Play className='size-3.5 fill-current' />
            {attachment.duration_ms ? formatDuration(attachment.duration_ms) : 'Video'}
          </span>
        </span>
      )}
      {more > 0 && (
        <span className='absolute inset-0 flex items-center justify-center bg-black/50 text-xl font-semibold text-white'>
          +{more}
        </span>
      )}
    </button>
  )
}

/**
 * A message's files as the phone shows them: its photos and videos as an album that opens in the viewer, voice notes
 * to play in place, and other files to download.
 */
const MessageAttachments = ({ attachments, isMine, isUnheard = false, onOpenMedia, onPlayVoice }: Props) => {
  const media = attachments.filter(isMedia)
  const shown = media.slice(0, ALBUM_TILES_MAX)
  const single = media.length === 1 ? media[0] : undefined
  // One photo keeps its shape, within bounds
  const aspect = single?.width && single.height ? single.width / single.height : 4 / 3

  return (
    <div className='flex flex-col gap-1.5'>
      {single && (
        <MediaTile
          className='max-h-80 w-80 max-w-full'
          aspect={aspect}
          attachment={single}
          more={0}
          onOpen={() => {
            onOpenMedia(0)
          }}
        />
      )}
      {media.length > 1 && (
        <div className='grid w-80 max-w-full grid-cols-2 gap-1'>
          {shown.map((attachment, index) => (
            <MediaTile
              key={attachment.id}
              className={cn('aspect-square', shown.length === 3 && index === 0 && 'col-span-2 aspect-[2/1]')}
              attachment={attachment}
              more={index === shown.length - 1 ? media.length - shown.length : 0}
              onOpen={() => {
                onOpenMedia(index)
              }}
            />
          ))}
        </div>
      )}
      {attachments
        .filter((attachment) => attachment.kind === AttachmentKind.audio)
        .map((attachment) => (
          <VoiceNote
            key={attachment.id}
            attachment={attachment}
            isMine={isMine}
            isUnheard={isUnheard}
            onPlay={onPlayVoice}
          />
        ))}
      {attachments
        .filter((attachment) => attachment.kind === AttachmentKind.file)
        .map((attachment) => (
          <button
            key={attachment.id}
            type='button'
            className={cn(
              'flex w-72 max-w-full items-center gap-3 rounded-lg px-3 py-2 text-left',
              isMine ? 'bg-white/15 hover:bg-white/25' : 'bg-muted hover:bg-accent',
            )}
            onClick={() => {
              openFile(attachment.stored_file_id).catch((error: unknown) => {
                console.error('[ROOM] Could not open the file', error)
              })
            }}
          >
            <FileText className='size-8 shrink-0 opacity-70' />
            <span className='flex min-w-0 flex-col'>
              <span className='truncate font-medium'>{attachment.name}</span>
              <span className='text-xs opacity-70'>
                {attachment.size_bytes ? formatSize(attachment.size_bytes) : 'File'}
              </span>
            </span>
          </button>
        ))}
    </div>
  )
}

export default MessageAttachments
