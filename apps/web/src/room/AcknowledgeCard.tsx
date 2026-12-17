import type { MessageRow } from '@jalwa/client/queries/selectRoomMessages'
import acknowledgeMessage from '@jalwa/client/writes/acknowledgeMessage'
import useClientDatabase from '@jalwa/hooks/useClientDatabase'
import { CheckCheck } from 'lucide-react'

import { useRoom } from './RoomContext.tsx'

type Props = { message: MessageRow }

/**
 * Under an @important message, as on the phone: an Acknowledge button for the people it's for, which stays as a tick
 * once pressed, and for its sender how many have acknowledged it, which opens who has and who hasn't.
 */
const AcknowledgeCard = ({ message }: Props) => {
  const db = useClientDatabase()
  const { room, members, userId, extras, onAction } = useRoom()
  const acknowledgedIds = new Set((extras.acknowledgedByMessage.get(message.id) ?? []).map((row) => row.user_id))
  const others = members.filter((member) => member.user_id !== message.author_user_id)

  if (message.author_user_id === userId) {
    const count = others.filter((member) => acknowledgedIds.has(member.user_id)).length
    return (
      <button
        type='button'
        className='flex items-center gap-1.5 text-sm font-medium underline-offset-2 hover:underline'
        onClick={() => {
          onAction('info', message)
        }}
      >
        <CheckCheck className='size-4' />
        {count} of {others.length} acknowledged
      </button>
    )
  }

  if (acknowledgedIds.has(userId)) {
    return (
      <p className='flex items-center gap-1.5 text-sm text-muted-foreground'>
        <CheckCheck className='size-4' />
        You acknowledged this
      </p>
    )
  }

  return (
    <button
      type='button'
      className='flex items-center gap-1.5 self-start rounded-lg border border-primary px-3 py-1 text-sm font-medium text-primary hover:bg-primary/10'
      onClick={() => {
        acknowledgeMessage(db, {
          messageId: message.id,
          roomId: message.room_id,
          workspaceId: room.workspace_id,
          userId,
        }).catch((error: unknown) => {
          console.error('[ROOM] Could not acknowledge the message', error)
        })
      }}
    >
      <CheckCheck className='size-4' />
      Acknowledge
    </button>
  )
}

export default AcknowledgeCard
