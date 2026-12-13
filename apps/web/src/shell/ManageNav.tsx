import can from '@jalwa/shared/permissions/can'
import { Link } from '@tanstack/react-router'
import { Building2, CreditCard, ExternalLink, Users } from 'lucide-react'

import { useNavigation } from '../screens/NavigationContext.tsx'
import { BILLING_URL } from '../settings.ts'

const LINK_CLASS =
  'flex h-8 items-center gap-2 rounded-md px-2 text-sm hover:bg-sidebar-accent data-[status=active]:bg-sidebar-accent data-[status=active]:font-medium [&_svg]:size-4 [&_svg]:text-muted-foreground'

// The manage side of the sidebar, for admins: the workspace, the organisation, and billing on the website
const ManageNav = () => {
  const { actor, workspace } = useNavigation()
  const canEditOrganisation = can(actor, 'organisation.edit', {
    type: 'organisation',
    organisationId: workspace.organisation_id,
  })

  return (
    <nav aria-label='Manage' className='flex flex-col gap-0.5 px-2 pb-2'>
      <Link
        to='/w/$workspaceId/manage'
        params={{ workspaceId: workspace.id }}
        activeOptions={{ exact: true }}
        className={LINK_CLASS}
      >
        <Users /> Workspace
      </Link>
      {canEditOrganisation && (
        <Link to='/w/$workspaceId/manage/organisation' params={{ workspaceId: workspace.id }} className={LINK_CLASS}>
          <Building2 /> Organisation
        </Link>
      )}
      {canEditOrganisation && BILLING_URL && (
        <a href={BILLING_URL} target='_blank' rel='noreferrer' className={LINK_CLASS}>
          <CreditCard /> <span className='flex-1'>Billing</span> <ExternalLink />
        </a>
      )}
    </nav>
  )
}

export default ManageNav
