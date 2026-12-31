import readListOf from '@jalwa/client/readListOf'
import { cn } from 'cn'
import { useState } from 'react'
import { toast } from 'sonner'

import request from '../api/request.ts'
import messageOf from '../components/messageOf.ts'
import InitialsAvatar from '../components/InitialsAvatar.tsx'
import { Button } from '../components/ui/button.tsx'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../components/ui/dialog.tsx'
import { useRoom } from './RoomContext.tsx'

type Props = {
  messageId: string
  // The person's own, or anyone's for those who may see it
  authorUserId: string
  // The message's seq; null while it is still on its way
  seq: number | null
  // For an @important message, who has acknowledged it; null for any other
  acknowledgedUserIds: string[] | null
  onClose: () => void
}

// Who reacted to a message, who has read it, who has it on their device but hasn't read it, and who doesn't have it
// yet, from how far each member has read and received the room, as on the phone. People who have never signed in are
// greyed out on their own, since they can't have read it. Its author can nudge anyone who hasn't read it, which buzzes
// their phone; an admin looking at someone else's message can't, as the nudge comes from the author.
const MessageInfoDialog = ({ messageId, authorUserId, seq, acknowledgedUserIds, onClose }: Props) => {
  const { members, userId, receipts, extras, nameOf } = useRoom()
  const reactions = extras.reactionsByMessage.get(messageId) ?? []
  const isMine = authorUserId === userId
  const [nudgedUserIds, setNudgedUserIds] = useState<string[]>([])

  // Shown as nudged at once, so a second click can't send another, and taken back if it fails
  const handleNudge = async (personId: string) => {
    setNudgedUserIds((userIds) => [...userIds, personId])
    try {
      await request(`/messages/${messageId}/nudges`, { method: 'POST', body: { userId: personId } })
    } catch (error) {
      setNudgedUserIds((userIds) => userIds.filter((id) => id !== personId))
      toast.error('Couldn’t nudge them', { description: messageOf(error) })
    }
  }
  const others = members.filter((member) => member.user_id !== authorUserId)
  const { acknowledged, readers, delivered, waiting, neverSignedIn } = readListOf({
    others,
    receipts,
    seq,
    acknowledgedUserIds,
  })

  const section = (title: string, people: typeof others, testId: string, { isGreyed = false, canNudge = false } = {}) =>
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
              <span className='flex-1'>{person.name ?? 'Someone'}</span>
              {canNudge &&
                (nudgedUserIds.includes(person.user_id) ? (
                  <span className='text-sm text-muted-foreground'>Nudged</span>
                ) : (
                  <Button
                    variant='ghost'
                    size='sm'
                    aria-label={`Nudge ${person.name ?? 'them'}`}
                    onClick={() => void handleNudge(person.user_id)}
                  >
                    Nudge
                  </Button>
                ))}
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
            {reactions.length > 0 && (
              <section data-testid='info-reactions' className='flex flex-col gap-1'>
                <h3 className='text-xs font-semibold text-muted-foreground uppercase'>{`Reactions, ${reactions.length}`}</h3>
                <ul className='flex flex-col'>
                  {reactions.map((reaction) => (
                    <li key={reaction.user_id} className='flex items-center gap-3 py-1.5'>
                      <InitialsAvatar name={nameOf(reaction.user_id)} className='size-8 text-xs' />
                      <span className='flex-1'>{reaction.user_id === userId ? 'You' : nameOf(reaction.user_id)}</span>
                      <span className='text-xl'>{reaction.emoji}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {acknowledgedUserIds &&
              section(`Acknowledged by ${acknowledged.length}`, acknowledged, 'info-acknowledged')}
            {section(
              acknowledgedUserIds ? `Read, not acknowledged, ${readers.length}` : `Read by ${readers.length}`,
              readers,
              'info-read',
            )}
            {section('Delivered, not read yet', delivered, 'info-delivered', { canNudge: isMine })}
            {section('Not delivered yet', waiting, 'info-waiting', { canNudge: isMine })}
            {section('Never signed in', neverSignedIn, 'info-never-signed-in', { isGreyed: true })}
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}

export default MessageInfoDialog
