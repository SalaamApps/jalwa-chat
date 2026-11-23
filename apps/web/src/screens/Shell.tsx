import { useQuery } from '@powersync/react'
import { useEffect, useMemo, useState } from 'react'

import { NavigationContext, type Place } from './NavigationContext.tsx'
import Sidebar from './Sidebar.tsx'
import StartScreen from './StartScreen.tsx'
import { type Me, useSession } from '../auth/SessionContext.tsx'
import { TypingProvider } from '../data/TypingContext.tsx'
import useActor from '../data/useActor.ts'
import AdminScreen from './admin/AdminScreen.tsx'
import OrganisationScreen from './admin/OrganisationScreen.tsx'
import SavedScreen from './personal/SavedScreen.tsx'
import ScheduledScreen from './personal/ScheduledScreen.tsx'
import SettingsScreen from './personal/SettingsScreen.tsx'
import TasksScreen from './personal/TasksScreen.tsx'
import RoomScreen from './room/RoomScreen.tsx'

type Props = {
  me: Me
}

const PlaceScreen = ({ place }: { place: Place }) => {
  switch (place.kind) {
    case 'room':
      return <RoomScreen key={place.roomId} roomId={place.roomId} messageId={place.messageId} />
    case 'saved':
      return <SavedScreen />
    case 'tasks':
      return <TasksScreen />
    case 'scheduled':
      return <ScheduledScreen />
    case 'settings':
      return <SettingsScreen />
    case 'admin':
      return <AdminScreen />
    case 'organisation':
      return <OrganisationScreen />
    case 'start':
      return <StartScreen />
  }
}

const Shell = ({ me }: Props) => {
  const { reloadMe } = useSession()
  const actor = useActor(me.user.id)
  const [workspaceId, setWorkspaceId] = useState<string | null>(null)
  const [place, setPlace] = useState<Place>({ kind: 'start' })

  // Names of organisations and workspaces never sync, so read them again whenever the memberships change
  const { data: memberships } = useQuery<{ id: string }>(
    'SELECT workspace_id AS id FROM workspace_member WHERE user_id = ?1 UNION ALL SELECT id FROM organisation_member',
    [me.user.id],
  )
  const membershipKey = memberships.map((row) => row.id).join()
  useEffect(() => {
    if (membershipKey) void reloadMe()
  }, [membershipKey, reloadMe])

  const workspace = me.workspaces.find(($workspace) => $workspace.id === workspaceId) ?? me.workspaces[0]

  const navigation = useMemo(
    () =>
      workspace && {
        me,
        actor,
        workspace,
        place,
        go: (next: Place) => {
          if (next.kind === 'room' && next.workspaceId) setWorkspaceId(next.workspaceId)
          setPlace(next)
        },
      },
    [me, actor, workspace, place],
  )

  if (!navigation) {
    return (
      <main className='mx-auto max-w-2xl px-6'>
        <StartScreen />
      </main>
    )
  }

  return (
    <NavigationContext value={navigation}>
      <TypingProvider>
        <div className='flex h-screen'>
          <nav className='flex w-14 flex-col items-center gap-2 border-r border-zinc-200 bg-zinc-900 py-3'>
            {me.workspaces.map(($workspace) => (
              <button
                key={$workspace.id}
                className={`size-9 rounded-md text-sm font-semibold ${$workspace.id === workspace?.id ? 'bg-white text-zinc-900' : 'bg-zinc-700 text-white hover:bg-zinc-600'}`}
                type='button'
                title={$workspace.name}
                onClick={() => {
                  setWorkspaceId($workspace.id)
                  setPlace({ kind: 'start' })
                }}
              >
                {$workspace.name.slice(0, 2).toUpperCase()}
              </button>
            ))}
          </nav>
          <Sidebar />
          <main className='flex min-w-0 flex-1 flex-col'>
            <PlaceScreen place={place} />
          </main>
        </div>
      </TypingProvider>
    </NavigationContext>
  )
}

export default Shell
