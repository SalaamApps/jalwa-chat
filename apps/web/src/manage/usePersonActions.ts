import {
  canBeOwner,
  canBeRemoved,
  canBeSuspended,
  canRunWorkspace,
  isAdmin,
  isOwner,
  isSuspended,
  type WorkspaceMember,
} from '@jalwa/client/workspaceMembers'
import can from '@jalwa/shared/permissions/can'
import { WorkspaceRole } from '@jalwa/shared/roles'
import { toast } from 'sonner'

import request from '../api/request.ts'
import { useWorkspace } from '../shell/WorkspaceContext.tsx'
import { type Confirmation, useConfirm } from '../components/ConfirmContext.tsx'
import messageOf from '../components/messageOf.ts'
import type { NamedSlip, Slip } from './SlipsDialog.tsx'

export type PersonAction = {
  key: string
  label: string
  isDestructive?: boolean
  run: () => Promise<void>
}

type Options = {
  // After any change, made or refused, so the page shows what the server holds
  onChanged: () => void
  onSlips: (slips: NamedSlip[]) => void
  onRemoved?: () => void
}

type Method = 'POST' | 'PUT' | 'DELETE'

/**
 * What an admin can do to a person, as the backend allows it, each asking first and saying what it does. A table row's
 * menu offers them as quick fixes, and the person's page as buttons. Kept in step with the phone's PersonScreen.
 */
const usePersonActions = (member: WorkspaceMember, { onChanged, onSlips, onRemoved }: Options): PersonAction[] => {
  const { me, actor, workspace } = useWorkspace()
  const confirm = useConfirm()
  const workspaceTarget = {
    type: 'workspace',
    organisationId: workspace.organisation_id,
    workspaceId: workspace.id,
  } as const
  const organisationTarget = { type: 'organisation', organisationId: workspace.organisation_id } as const
  const isMe = member.id === me.user.id
  const name = member.preferred_name ?? member.name ?? 'them'
  const suspensionPath = `/organisations/${workspace.organisation_id}/members/${member.id}/suspension`

  const change = async (what: string, path: string, init: { method: Method; body?: unknown }) => {
    try {
      await request(path, init)
      return true
    } catch (error) {
      toast.error(`Couldn’t ${what}`, { description: messageOf(error) })
      return false
    } finally {
      onChanged()
    }
  }

  const askThenChange = async (
    confirmation: Confirmation,
    what: string,
    path: string,
    init: { method: Method; body?: unknown },
  ) => {
    if (await confirm(confirmation)) return change(what, path, init)
    return false
  }

  const actions: PersonAction[] = []

  if (member.managed && can(actor, 'member.manage_accounts', workspaceTarget)) {
    actions.push({
      key: 'reset-password',
      label: 'Reset password',
      run: async () => {
        const isConfirmed = await confirm({
          title: `Reset ${name}’s password?`,
          description: 'Their old password stops working, and they’re signed out everywhere. You get a new slip.',
          confirmLabel: 'Reset password',
        })
        if (!isConfirmed) return
        try {
          const { slip } = await request<{ slip: Slip }>(
            `/organisations/${workspace.organisation_id}/members/${member.id}/password-reset`,
            { method: 'POST' },
          )
          onSlips([{ ...slip, name: member.name ?? slip.username }])
        } catch (error) {
          toast.error('Couldn’t reset the password', { description: messageOf(error) })
        }
      },
    })
  }

  if (
    !isMe &&
    !isOwner(member) &&
    (isAdmin(member) || canRunWorkspace(member)) &&
    can(actor, 'member.set_role', workspaceTarget)
  ) {
    const isPromoting = !isAdmin(member)
    actions.push({
      key: 'admin',
      label: isPromoting ? 'Make admin' : 'Remove as admin',
      run: async () => {
        const isConfirmed = await confirm({
          title: isPromoting ? `Make ${name} an admin?` : `Stop ${name} being an admin?`,
          description: isPromoting
            ? `Admins of ${workspace.name} read every room in it, and can add and remove people.${member.managed ? ' Their password changes too, so you get a new slip to give them.' : ''}`
            : `They stay in ${workspace.name} and in the rooms they joined.`,
          confirmLabel: isPromoting ? 'Make admin' : 'Remove as admin',
        })
        if (!isConfirmed) return
        try {
          // A managed account made an admin gets a new password, on a slip
          const result = await request<{ slip: Slip } | null>(`/workspaces/${workspace.id}/members/${member.id}/role`, {
            method: 'PUT',
            body: { role: isPromoting ? WorkspaceRole.admin : WorkspaceRole.member },
          })
          if (result) onSlips([{ ...result.slip, name: member.name ?? result.slip.username }])
        } catch (error) {
          toast.error('Couldn’t change their role', { description: messageOf(error) })
        } finally {
          onChanged()
        }
      },
    })
  }

  if (!isMe && can(actor, 'organisation.manage_owners', organisationTarget)) {
    if (isOwner(member)) {
      actions.push({
        key: 'owner',
        label: 'Remove as owner',
        run: async () => {
          await askThenChange(
            {
              title: `Stop ${name} being an owner?`,
              description: 'They stay an admin of every workspace. You can change that on their page in each one.',
              confirmLabel: 'Remove as owner',
            },
            'stop them being an owner',
            `/organisations/${workspace.organisation_id}/owners/${member.id}`,
            { method: 'DELETE' },
          )
        },
      })
    } else if (canBeOwner(member)) {
      actions.push({
        key: 'owner',
        label: 'Make owner',
        run: async () => {
          await askThenChange(
            {
              title: `Make ${name} an owner?`,
              description: 'Owners run the whole organisation, every workspace in it.',
              confirmLabel: 'Make owner',
            },
            'make them an owner',
            `/organisations/${workspace.organisation_id}/owners`,
            { method: 'POST', body: { userId: member.id } },
          )
        },
      })
    }
  }

  if (!isMe && canBeSuspended(member) && can(actor, 'member.suspend', organisationTarget)) {
    actions.push(
      isSuspended(member)
        ? {
            key: 'suspend',
            label: 'Let back in',
            run: async () => {
              await change('let them back in', suspensionPath, { method: 'DELETE' })
            },
          }
        : {
            key: 'suspend',
            label: 'Suspend',
            isDestructive: true,
            run: async () => {
              await askThenChange(
                {
                  title: `Suspend ${name}?`,
                  description: 'They’re signed out and can’t sign in until you let them back in.',
                  confirmLabel: 'Suspend',
                  isDestructive: true,
                },
                'suspend them',
                suspensionPath,
                { method: 'PUT' },
              )
            },
          },
    )
  }

  if (!isMe && canBeRemoved(member) && can(actor, 'member.remove', workspaceTarget)) {
    actions.push({
      key: 'remove',
      label: `Remove from ${workspace.name}`,
      isDestructive: true,
      run: async () => {
        const isRemoved = await askThenChange(
          {
            title: `Remove ${name} from ${workspace.name}?`,
            description: 'They leave every room in it.',
            confirmLabel: 'Remove',
            isDestructive: true,
          },
          'remove them',
          `/workspaces/${workspace.id}/members/${member.id}`,
          { method: 'DELETE' },
        )
        if (isRemoved) onRemoved?.()
      },
    })
  }

  return actions
}

export default usePersonActions
