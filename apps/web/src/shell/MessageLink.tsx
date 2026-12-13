import selectRoom from '@jalwa/client/queries/selectRoom'
import useClientDatabase from '@jalwa/hooks/useClientDatabase'
import { useQuery, useStatus } from '@powersync/react'
import { Link, Navigate, useParams } from '@tanstack/react-router'

import { Button } from '../components/ui/button.tsx'
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from '../components/ui/empty.tsx'
import LoadingScreen from './LoadingScreen.tsx'

// A link to a message names only its room, so the room's workspace comes from the rooms this account holds
const MessageLink = () => {
  const { roomId, messageId } = useParams({ from: '/_app/message/$roomId/$messageId' })
  const db = useClientDatabase()
  const { hasSynced } = useStatus()
  const { data, isLoading } = useQuery(selectRoom(db, { roomId: roomId.toLowerCase() }))
  const room = data.at(0)

  if (room) {
    return (
      <Navigate
        to='/w/$workspaceId/rooms/$roomId'
        params={{ workspaceId: room.workspace_id, roomId: room.room_id }}
        search={{ message: messageId.toLowerCase() }}
        replace
      />
    )
  }
  // Before the first sync the account holds no rooms yet
  if (isLoading || !hasSynced) return <LoadingScreen />

  return (
    <main className='flex min-h-screen items-center justify-center p-6'>
      <Empty>
        <EmptyHeader>
          <EmptyTitle>This message isn't in your rooms</EmptyTitle>
          <EmptyDescription>
            It may be in a room you aren't in, or in another account. Switch account and open the link again.
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button asChild>
            <Link to='/'>Open Jalwa</Link>
          </Button>
        </EmptyContent>
      </Empty>
    </main>
  )
}

export default MessageLink
