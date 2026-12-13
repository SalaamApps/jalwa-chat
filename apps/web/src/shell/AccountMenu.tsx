import useWorkspaceUnread from '@jalwa/hooks/useWorkspaceUnread'
import { Link, useNavigate } from '@tanstack/react-router'
import { Check, ChevronsUpDown, LogOut, Settings } from 'lucide-react'

import InitialsAvatar from '../components/InitialsAvatar.tsx'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '../components/ui/alert-dialog.tsx'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '../components/ui/dropdown-menu.tsx'
import { useNavigation } from '../screens/NavigationContext.tsx'
import useSignOut from './useSignOut.ts'

/**
 * The menu at the foot of the sidebar: who is signed in and the workspace open, and from it every other workspace
 * with what is unread in it, their profile and settings, and signing out.
 */
const AccountMenu = () => {
  const { me, workspace } = useNavigation()
  const navigate = useNavigate()
  const { byWorkspace } = useWorkspaceUnread(me.user.id)
  const signOut = useSignOut()
  const name = me.user.preferred_name || me.user.name || me.user.email || 'You'
  const organisation = me.organisations.find(($organisation) => $organisation.id === workspace.organisation_id)

  // Each organisation with its workspaces, in the order /me gives them
  const organisations = me.organisations.flatMap(($organisation) => {
    const workspaces = me.workspaces.filter(($workspace) => $workspace.organisation_id === $organisation.id)
    return workspaces.length > 0 ? [{ organisation: $organisation, workspaces }] : []
  })

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger className='flex w-full items-center gap-3 rounded-lg p-2 text-left outline-none hover:bg-sidebar-accent focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-sidebar-accent'>
          <InitialsAvatar name={workspace.name} shape='rounded' className='size-9 text-xs' />
          <span className='flex min-w-0 flex-1 flex-col'>
            <span className='truncate text-sm font-semibold'>{workspace.name}</span>
            <span className='truncate text-xs text-muted-foreground'>
              {name}
              {organisation && ` · ${organisation.name}`}
            </span>
          </span>
          <ChevronsUpDown className='size-4 shrink-0 text-muted-foreground' />
        </DropdownMenuTrigger>
        <DropdownMenuContent side='top' align='start' className='w-(--radix-dropdown-menu-trigger-width) min-w-64'>
          <DropdownMenuLabel className='flex flex-col'>
            <span className='truncate'>{name}</span>
            {me.user.email && (
              <span className='truncate text-xs font-normal text-muted-foreground'>{me.user.email}</span>
            )}
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          {organisations.map(({ organisation: $organisation, workspaces }) => (
            <DropdownMenuGroup key={$organisation.id}>
              {organisations.length > 1 && (
                <DropdownMenuLabel className='text-xs font-normal text-muted-foreground'>
                  {$organisation.name}
                </DropdownMenuLabel>
              )}
              {workspaces.map(($workspace) => {
                const unread = byWorkspace.get($workspace.id)
                return (
                  <DropdownMenuItem
                    key={$workspace.id}
                    onSelect={() => void navigate({ to: '/w/$workspaceId', params: { workspaceId: $workspace.id } })}
                  >
                    <InitialsAvatar name={$workspace.name} shape='rounded' className='size-6 text-[10px]' />
                    <span className='flex-1 truncate'>{$workspace.name}</span>
                    {unread?.mentioned && <span className='text-xs font-semibold text-primary'>@</span>}
                    {Boolean(unread?.unreadRooms) && (
                      <span className='text-xs font-semibold text-primary'>{unread?.unreadRooms}</span>
                    )}
                    {$workspace.id === workspace.id && <Check className='text-muted-foreground' />}
                  </DropdownMenuItem>
                )
              })}
            </DropdownMenuGroup>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem asChild>
            <Link to='/w/$workspaceId/settings' params={{ workspaceId: workspace.id }}>
              <Settings /> Profile and settings
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => void signOut.requestSignOut()}>
            <LogOut /> Sign out
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <AlertDialog open={signOut.isConfirming} onOpenChange={signOut.setIsConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Sign out and lose unsent changes?</AlertDialogTitle>
            <AlertDialogDescription>
              Some changes you made have not been sent yet. Signing out now deletes them from this computer.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Stay signed in</AlertDialogCancel>
            <AlertDialogAction variant='destructive' onClick={() => void signOut.signOutNow()}>
              Sign out
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

export default AccountMenu
