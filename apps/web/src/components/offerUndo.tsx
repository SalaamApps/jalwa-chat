import { X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'

import { Button } from './ui/button.tsx'

const UNDO_SECONDS = 5

/**
 * Undo in place of "are you sure?", as on the phone: a toast says what was done and offers Undo for a few seconds,
 * counting down, with an X to close it. A new offer replaces the last, so ticking off several stays quick.
 */
const offerUndo = (text: string, onUndo: () => void) => {
  const key = Date.now()
  toast.custom((id) => <UndoToast key={key} id={id} text={text} onUndo={onUndo} />, {
    id: 'undo',
    duration: Infinity,
  })
}

export default offerUndo

type Props = { id: string | number; text: string; onUndo: () => void }

const UndoToast = ({ id, text, onUndo }: Props) => {
  const [secondsLeft, setSecondsLeft] = useState(UNDO_SECONDS)

  useEffect(() => {
    const timer = setInterval(() => {
      setSecondsLeft((seconds) => seconds - 1)
    }, 1000)
    return () => {
      clearInterval(timer)
    }
  }, [])

  useEffect(() => {
    if (secondsLeft <= 0) toast.dismiss(id)
  }, [secondsLeft, id])

  return (
    <div className='flex w-(--width) items-center gap-3 rounded-lg border bg-popover p-3 text-sm text-popover-foreground shadow-lg'>
      <span
        aria-label={`${String(secondsLeft)} seconds to undo`}
        className='flex size-6 shrink-0 items-center justify-center rounded-full border-2 border-muted-foreground/40 text-xs font-semibold tabular-nums'
      >
        {secondsLeft}
      </span>
      <span className='min-w-0 flex-1'>{text}</span>
      <Button
        size='sm'
        variant='outline'
        onClick={() => {
          onUndo()
          toast.dismiss(id)
        }}
      >
        Undo
      </Button>
      <Button
        size='icon-sm'
        variant='ghost'
        aria-label='Close'
        onClick={() => {
          toast.dismiss(id)
        }}
      >
        <X />
      </Button>
    </div>
  )
}
