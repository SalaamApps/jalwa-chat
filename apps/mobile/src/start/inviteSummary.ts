import { WorkspaceRole } from '@jalwa/shared/roles'

// For a row from a backend from before roles were given, which has only the role's name
const ROLE_NAMES = {
  [WorkspaceRole.admin]: 'Admin',
  [WorkspaceRole.member]: 'Standard user',
} satisfies Record<WorkspaceRole, string>

type Invite = { role: WorkspaceRole; role_name?: string | null; expires_at: string; member_expires_at: string | null }

const dayOf = (iso: string, now: Date) => {
  const date = new Date(iso)
  return date.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    ...(date.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }),
  })
}

/**
 * One line under an invite: what the person joins as, and when the invite runs out. A guest's invite says when their
 * membership ends, too.
 */
const inviteSummary = (invite: Invite, now: Date): string => {
  const parts = [`${invite.role_name ?? ROLE_NAMES[invite.role]} role`]
  if (invite.member_expires_at) parts.push(`until ${dayOf(invite.member_expires_at, now)}`)
  parts.push(`Join by ${dayOf(invite.expires_at, now)}`)
  return parts.join(' · ')
}

export default inviteSummary
