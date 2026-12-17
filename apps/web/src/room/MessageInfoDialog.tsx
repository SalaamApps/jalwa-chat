import readListOf from '@jalwa/client/readListOf'
import { cn } from 'cn'

import InitialsAvatar from '../components/InitialsAvatar.tsx'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../components/ui/dialog.tsx'
import { useRoom } from './RoomContext.tsx'

type Props = {
  // The person's own message, by its seq; null while it is still on its way
  seq: number | null
  // For an @important message, who has acknowledged it; null for any other
  acknowledgedUserIds: string[] | null
  onClose: () => void
}

// Who has read the person's message, who has it on their device but hasn't read it, and who doesn't have it yet, from
// how far each member has read and received the room, as on the phone. People who have never signed in are greyed out
// on their own, since they can't have read it.
const MessageInfoDialog = ({ seq, acknowledgedUserIds, onClose }: Props) => {
  const { members, userId, receipts } = useRoom()
  const others = members.filter((member) => member.user_id !== userId)
  const { acknowledged, readers, delivered, waiting, neverSignedIn } = readListOf({
    others,
    receipts,
    seq,
    acknowledgedUserIds,
  })

  const section = (title: string, people: typeof others, testId: string, isGreyed = false) =>
    people.length > 0 && (
      <section data-testid={testId} className='flex flex-col gap-1'>
        <h3 className='text-xs font-semibold text-muted-foreground uppercase'>{title}</h3>
        <ul className='flex flex-col'>
          {people.map((person) => (
            <li
              key={person.user_id}
              className={cn('flex items-center gap-3 py-1.5', isGreyed && 'text-muted-foreground')}
            >
              <InitialsAvatar name={person.name ?? ''} className={cn('size-8 text-xs', isGreyed && 'grayscale')} />
              <span>{person.name ?? 'Someone'}</span>
            </li>
          ))}
        </ul>
      </section>
    )

  return (
    <Dialog
      open
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose()
      }}
    >
      <DialogContent className='sm:max-w-sm'>
        <DialogHeader>
          <DialogTitle>Message info</DialogTitle>
          {seq === null && <DialogDescription>Still sending. Nobody has it yet.</DialogDescription>}
        </DialogHeader>
        {seq !== null && (
          <div className='flex max-h-96 flex-col gap-4 overflow-y-auto'>
            {acknowledgedUserIds &&
              section(`Acknowledged by ${acknowledged.length}`, acknowledged, 'info-acknowledged')}
            {section(
              acknowledgedUserIds ? `Read, not acknowledged, ${readers.length}` : `Read by ${readers.length}`,
              readers,
              'info-read',
            )}
            {section('Delivered, not read yet', delivered, 'info-delivered')}
            {section('Not delivered yet', waiting, 'info-waiting')}
            {section('Never signed in', neverSignedIn, 'info-never-signed-in', true)}
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}

export default MessageInfoDialog
