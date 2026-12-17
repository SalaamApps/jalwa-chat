import { cn } from 'cn'
import { CircleCheck } from 'lucide-react'

type Props = {
  // Whose task it is, before the label, when it isn't the reader's own
  who?: string
  isDone: boolean
  // On the reader's own message, which is the accent colour
  isMine?: boolean
  onClick: () => void
}

/**
 * A plain task's tick, as on the phone: grey with a faint tick and "Mark as done" until it's pressed, then filled
 * with a tick and "Done", saying a second click undoes it.
 */
const DoneButton = ({ who, isDone, isMine = false, onClick }: Props) => (
  <button
    type='button'
    role='checkbox'
    aria-checked={isDone}
    aria-label={`${who ? `${who}: ` : ''}Mark as done`}
    title={isDone ? 'Click again to undo' : undefined}
    className={cn(
      'flex items-center gap-1.5 rounded-lg border px-3 py-1 text-left text-sm font-medium',
      isDone && !isMine && 'border-primary bg-primary text-primary-foreground hover:bg-primary/90',
      isDone && isMine && 'border-white bg-white text-primary hover:bg-white/90',
      !isDone && !isMine && 'border-muted-foreground/50 hover:bg-muted',
      !isDone && isMine && 'border-white/50 hover:bg-white/15',
    )}
    onClick={onClick}
  >
    <CircleCheck className={cn('size-4 shrink-0', !isDone && 'opacity-50')} strokeWidth={isDone ? 2.5 : 2} />
    <span className='flex flex-col leading-tight'>
      {isDone ? 'Done' : 'Mark as done'}
      {isDone && <span className='text-[11px] font-normal opacity-85'>Click again to undo</span>}
    </span>
  </button>
)

export default DoneButton
