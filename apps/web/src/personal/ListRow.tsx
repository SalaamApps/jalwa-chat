import { cn } from 'cn'
import type { ReactNode } from 'react'

export type Tone = 'due' | 'late' | 'quiet'

// Grey when nothing waits on it, red once its time has gone by. Keep in step with the phone's ListItem
export const toneOf = (isWaiting: boolean, time: Date | null, now: Date): Tone => {
  if (!isWaiting) return 'quiet'
  return time && time <= now ? 'late' : 'due'
}

const TONE_CLASSES: Record<Tone, string> = {
  due: 'text-primary',
  late: 'text-destructive',
  quiet: 'text-muted-foreground',
}

type Props = {
  // Where it is from, such as the room and who sent it
  meta: string
  // A time at the top right: red once it has gone by, grey when nothing waits on it
  when?: string | null
  tone?: Tone
  text: string
  // A line under the text, such as how far a task is
  status?: string | null
  // Before the text, such as a box to tick
  leading?: ReactNode
  // At the end, such as a menu of what can be done with it
  actions?: ReactNode
  isDone?: boolean
  // Opens it where it was sent; null when it can't be, such as from a room no longer here
  onOpen: (() => void) | null
}

/** A row of the Tasks and Saved pages, as the phone's lists show them: where from and when, the message, then where it is at. */
const ListRow = ({ meta, when, tone = 'due', text, status, leading, actions, isDone = false, onOpen }: Props) => {
  const body = (
    <>
      <span className='flex items-center gap-2'>
        <span className='min-w-0 flex-1 truncate text-xs text-muted-foreground'>{meta}</span>
        {when && <span className={cn('shrink-0 text-xs font-medium', TONE_CLASSES[tone])}>{when}</span>}
      </span>
      <span className={cn('line-clamp-2 text-sm', isDone && 'text-muted-foreground line-through')}>{text}</span>
      {status && <span className='text-xs text-muted-foreground'>{status}</span>}
    </>
  )

  return (
    <li className='group/row flex items-start gap-3 border-b px-3 py-2.5 last:border-b-0 hover:bg-muted/50'>
      {leading}
      {onOpen ? (
        <button type='button' className='flex min-w-0 flex-1 flex-col gap-0.5 text-left' onClick={onOpen}>
          {body}
        </button>
      ) : (
        <div className='flex min-w-0 flex-1 flex-col gap-0.5'>{body}</div>
      )}
      {actions}
    </li>
  )
}

export default ListRow
