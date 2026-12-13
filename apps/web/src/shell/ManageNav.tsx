import can from '@jalwa/shared/permissions/can'
import type { Action } from '@jalwa/shared/permissions/actions'
import { Link } from '@tanstack/react-router'
import {
  Archive,
  Building2,
  Flag,
  CreditCard,
  ExternalLink,
  FileUp,
  History,
  MessagesSquare,
  Settings,
  Tags,
  Users,
} from 'lucide-react'
import type { ComponentType } from 'react'

import { useNavigation } from '../screens/NavigationContext.tsx'
import { BILLING_URL } from '../settings.ts'

const LINK_CLASS =
  'flex h-8 items-center gap-2 rounded-md px-2 text-sm hover:bg-sidebar-accent data-[status=active]:bg-sidebar-accent data-[status=active]:font-medium [&_svg]:size-4 [&_svg]:text-muted-foreground'

const HEADING_CLASS = 'px-2 pt-3 pb-1 text-xs font-medium text-muted-foreground'

type Page = {
  to:
    | '/w/$workspaceId/manage/people'
    | '/w/$workspaceId/manage/rooms'
    | '/w/$workspaceId/manage/labels'
    | '/w/$workspaceId/manage/import'
    | '/w/$workspaceId/manage/archive'
    | '/w/$workspaceId/manage/activity'
    | '/w/$workspaceId/manage/settings'
  label: string
  Icon: ComponentType
  action: Action
}

// The workspace's pages, each shown to whoever its action lets in, as the backend checks the same
const WORKSPACE_PAGES: Page[] = [
  { to: '/w/$workspaceId/manage/people', label: 'People', Icon: Users, action: 'member.list' },
  { to: '/w/$workspaceId/manage/rooms', label: 'Rooms', Icon: MessagesSquare, action: 'room.list' },
  { to: '/w/$workspaceId/manage/labels', label: 'Labels', Icon: Tags, action: 'label.manage' },
  { to: '/w/$workspaceId/manage/import', label: 'Import and export', Icon: FileUp, action: 'member.invite' },
  { to: '/w/$workspaceId/manage/archive', label: 'Archive', Icon: Archive, action: 'archive.read' },
  { to: '/w/$workspaceId/manage/activity', label: 'Activity', Icon: History, action: 'activity.read' },
  { to: '/w/$workspaceId/manage/settings', label: 'Workspace settings', Icon: Settings, action: 'member.list' },
]

// The manage side of the sidebar, for admins: the workspace's pages, then the organisation's and billing
const ManageNav = () => {
  const { actor, workspace } = useNavigation()
  const workspaceTarget = {
    type: 'workspace',
    organisationId: workspace.organisation_id,
    workspaceId: workspace.id,
  } as const
  const canEditOrganisation = can(actor, 'organisation.edit', {
    type: 'organisation',
    organisationId: workspace.organisation_id,
  })
  const canManageOwners = can(actor, 'organisation.manage_owners', {
    type: 'organisation',
    organisationId: workspace.organisation_id,
  })
  const pages = WORKSPACE_PAGES.filter((page) => can(actor, page.action, workspaceTarget))

  return (
    <nav aria-label='Manage' className='flex flex-col gap-0.5 px-2 pb-2'>
      <span className={HEADING_CLASS}>{workspace.name}</span>
      {pages.map(({ to, label, Icon }) => (
        <Link key={to} to={to} params={{ workspaceId: workspace.id }} className={LINK_CLASS}>
          <Icon /> {label}
        </Link>
      ))}
      {canEditOrganisation && (
        <>
          <span className={HEADING_CLASS}>Organisation</span>
          <Link to='/w/$workspaceId/manage/organisation' params={{ workspaceId: workspace.id }} className={LINK_CLASS}>
            <Building2 /> Organisation
          </Link>
          {canManageOwners && (
            <Link to='/w/$workspaceId/manage/reports' params={{ workspaceId: workspace.id }} className={LINK_CLASS}>
              <Flag /> Reported messages
            </Link>
          )}
          {BILLING_URL && (
            <a href={BILLING_URL} target='_blank' rel='noreferrer' className={LINK_CLASS}>
              <CreditCard /> <span className='flex-1'>Manage subscription</span> <ExternalLink />
            </a>
          )}
        </>
      )}
    </nav>
  )
}

export default ManageNav
