import { formatDuration } from '@jalwa/client/fileSizes'
import parseJsonColumn from '@jalwa/client/parseJsonColumn'
import type { AttachmentRow } from '@jalwa/client/queries/selectRoomAttachments'
import { WAVEFORM_BARS } from '@jalwa/client/waveformOf'
import { cn } from 'cn'
import { Pause, Play } from 'lucide-react'
import type { MouseEvent } from 'react'

import { useVoicePlayer } from './VoicePlayerContext.tsx'

type Props = {
  attachment: AttachmentRow
  isMine: boolean
  // A note replying to the person that they haven't played, marked with a dot until they do
  isUnheard?: boolean
  onPlay: (attachment: AttachmentRow) => void
}

/**
 * A voice note: play and pause, its saved waveform filling as it plays, a click on it to move, its length, and, while
 * it's the one playing, its speed, as on the phone.
 */
const VoiceNote = ({ attachment, isMine, isUnheard = false, onPlay }: Props) => {
  const player = useVoicePlayer()
  const isCurrent = player.currentId === attachment.id
  const isPlaying = isCurrent && player.isPlaying
  const progress = isCurrent ? player.progress : 0
  const saved = parseJsonColumn<number[]>(attachment.waveform, [])
  const peaks = saved.length > 0 ? saved : Array.from({ length: WAVEFORM_BARS }, () => 0)

  const handleSeek = (event: MouseEvent<HTMLButtonElement>) => {
    if (!isCurrent) return
    const box = event.currentTarget.getBoundingClientRect()
    player.seek((event.clientX - box.left) / box.width)
  }

  return (
    <div className='flex w-72 max-w-full items-center gap-3'>
      <button
        type='button'
        aria-label={isPlaying ? 'Pause the voice note' : 'Play the voice note'}
        className={cn(
          'flex size-9 shrink-0 items-center justify-center rounded-full',
          isMine ? 'bg-white text-primary' : 'bg-primary text-primary-foreground',
        )}
        onClick={() => {
          if (isPlaying) player.pause()
          else onPlay(attachment)
        }}
      >
        {isPlaying ? (
          <Pause className='size-4 fill-current' />
        ) : (
          <Play className='size-4 translate-x-px fill-current' />
        )}
      </button>
      <button
        type='button'
        tabIndex={-1}
        aria-hidden
        className='flex h-8 flex-1 items-center gap-px'
        onClick={handleSeek}
      >
        {peaks.map((peak, index) => (
          <span
            key={index}
            className={cn('flex-1 rounded-full', index / peaks.length < progress ? 'bg-current' : 'bg-current/35')}
            style={{ height: `${Math.max(8, (peak / 255) * 100)}%` }}
          />
        ))}
      </button>
      <span className='w-10 shrink-0 text-right text-xs tabular-nums opacity-75'>
        {attachment.duration_ms ? formatDuration(attachment.duration_ms) : ''}
      </span>
      {isUnheard && !isCurrent && (
        <span role='img' aria-label='Not played yet' className='size-2 shrink-0 rounded-full bg-primary' />
      )}
      {isCurrent && (
        <button
          type='button'
          aria-label={`Speed ${player.rate} times`}
          className='shrink-0 rounded-full bg-current/15 px-2 py-0.5 text-xs font-bold tabular-nums'
          onClick={player.nextRate}
        >
          {player.rate}×
        </button>
      )}
    </div>
  )
}

export default VoiceNote
