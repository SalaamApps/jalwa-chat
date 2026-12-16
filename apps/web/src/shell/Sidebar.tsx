import can from '@jalwa/shared/permissions/can'
import { Link, useMatchRoute } from '@tanstack/react-router'
import { cn } from 'cn'

import { ScrollArea } from '../components/ui/scroll-area.tsx'
import { useWorkspace } from './WorkspaceContext.tsx'
import AccountMenu from './AccountMenu.tsx'
import ChatNav from './ChatNav.tsx'
import ManageNav from './ManageNav.tsx'

const TAB_CLASS =
  'flex h-7 flex-1 items-center justify-center rounded-md text-sm font-medium text-muted-foreground data-selected:bg-background data-selected:text-foreground data-selected:shadow-sm'

/**
 * The sidebar: chat or manage at the top for admins, the rooms or the admin pages below, and the account menu at the
 * foot, where the workspaces and (later) the other accounts on this computer are.
 */
const Sidebar = ({ className }: { className?: string }) => {
  const { actor, workspace } = useWorkspace()
  const matchRoute = useMatchRoute()
  const isManaging = Boolean(matchRoute({ to: '/w/$workspaceId/manage', fuzzy: true }))
  const canManage = can(actor, 'member.list', {
    type: 'workspace',
    organisationId: workspace.organisation_id,
    workspaceId: workspace.id,
  })

  return (
    <aside className={cn('flex w-72 shrink-0 flex-col border-r bg-sidebar text-sidebar-foreground', className)}>
      {canManage && (
        <div className='m-2 flex gap-1 rounded-lg bg-muted p-1' role='group' aria-label='Chat or manage'>
          <Link
            to='/w/$workspaceId'
            params={{ workspaceId: workspace.id }}
            data-selected={isManaging ? undefined : true}
            className={TAB_CLASS}
          >
            Chat
          </Link>
          <Link
            to='/w/$workspaceId/manage'
            params={{ workspaceId: workspace.id }}
            data-selected={isManaging ? true : undefined}
            className={TAB_CLASS}
          >
            Manage
          </Link>
        </div>
      )}
      <ScrollArea className={`min-h-0 flex-1 ${canManage ? '' : 'pt-2'}`}>
        {isManaging ? <ManageNav /> : <ChatNav />}
      </ScrollArea>
      <div className='border-t p-2'>
        <AccountMenu />
      </div>
    </aside>
  )
}

export default Sidebar
