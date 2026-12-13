import useWorkspaceUnread from '@jalwa/hooks/useWorkspaceUnread'
import { Link, useNavigate } from '@tanstack/react-router'
import { Check, ChevronsUpDown, Lock, LogOut, Plus, Settings } from 'lucide-react'
import { useState } from 'react'

import { useSession } from '../auth/SessionContext.tsx'
import InitialsAvatar from '../components/InitialsAvatar.tsx'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../components/ui/dialog.tsx'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '../components/ui/dropdown-menu.tsx'
import PasscodeForm from '../lock/PasscodeForm.tsx'
import { useNavigation } from '../screens/NavigationContext.tsx'
import SignOutDialog from './SignOutDialog.tsx'
import useSignOut from './useSignOut.ts'

/**
 * The menu at the foot of the sidebar: who is signed in and the workspace open. From it, the other accounts on this
 * computer, as teachers sharing one switch often; every workspace with what is unread in it; their profile and
 * settings; locking; and signing out.
 */
const AccountMenu = () => {
  const { me, workspace } = useNavigation()
  const { account, accounts, switchAccount, lock, setPasscode } = useSession()
  const [isSettingPasscode, setIsSettingPasscode] = useState(false)
  const navigate = useNavigate()
  const others = accounts.filter(($account) => $account.userId !== me.user.id)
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
          <DropdownMenuGroup className='max-h-60 overflow-y-auto'>
            {others.map(({ userId, summary }) => (
              <DropdownMenuItem key={userId} onSelect={() => void switchAccount(userId)}>
                <InitialsAvatar name={summary.name} className='size-6 text-[10px]' />
                <span className='flex min-w-0 flex-col'>
                  <span className='truncate'>{summary.name}</span>
                  <span className='truncate text-xs text-muted-foreground'>{summary.signsInWith}</span>
                </span>
              </DropdownMenuItem>
            ))}
            <DropdownMenuItem asChild>
              <Link to='/add-account'>
                <Plus /> Add an account
              </Link>
            </DropdownMenuItem>
          </DropdownMenuGroup>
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
          {account?.hasPasscode ? (
            <DropdownMenuItem onSelect={() => void lock()}>
              <Lock /> Lock now
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem
              onSelect={() => {
                setIsSettingPasscode(true)
              }}
            >
              <Lock /> Lock with a passcode…
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onSelect={() => void signOut.requestSignOut()}>
            <LogOut /> Sign out
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <SignOutDialog {...signOut} />
      <Dialog open={isSettingPasscode} onOpenChange={setIsSettingPasscode}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Lock with a passcode</DialogTitle>
            <DialogDescription>
              For a computer others use too. Jalwa locks when you switch account, and after 5 minutes without use.
            </DialogDescription>
          </DialogHeader>
          <PasscodeForm
            label={`Lock ${name} with a passcode`}
            description='You type it to open this account again on this computer.'
            submitLabel='Save'
            onSubmit={async (passcode) => {
              if (passcode) await setPasscode(passcode)
              setIsSettingPasscode(false)
            }}
          />
        </DialogContent>
      </Dialog>
    </>
  )
}

export default AccountMenu
