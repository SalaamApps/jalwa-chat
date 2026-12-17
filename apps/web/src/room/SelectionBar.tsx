import { Forward, X } from 'lucide-react'

import { Button } from '../components/ui/button.tsx'

type Props = {
  count: number
  onCancel: () => void
  onForward: () => void
}

/** In place of the room's header while messages are being picked, as on the phone: how many, and forwarding them. */
const SelectionBar = ({ count, onCancel, onForward }: Props) => (
  <header className='flex h-15 shrink-0 items-center gap-3 border-b bg-background px-2 md:px-4'>
    <Button variant='ghost' size='icon' aria-label='Stop selecting' onClick={onCancel}>
      <X />
    </Button>
    <p className='min-w-0 flex-1 font-semibold' role='status'>
      {count} selected
    </p>
    <Button disabled={count === 0} onClick={onForward}>
      <Forward />
      Forward
    </Button>
  </header>
)

export default SelectionBar
