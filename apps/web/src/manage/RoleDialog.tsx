import { changesPasswordOf, roleDescriptionOf, rolesToGiveOf } from '@jalwa/client/rolesToGive'
import type { WorkspaceMember } from '@jalwa/client/workspaceMembers'
import { useState } from 'react'

import request from '../api/request.ts'
import { Button } from '../components/ui/button.tsx'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog.tsx'
import { FieldError } from '../components/ui/field.tsx'
import { Label } from '../components/ui/label.tsx'
import { RadioGroup, RadioGroupItem } from '../components/ui/radio-group.tsx'
import { Spinner } from '../components/ui/spinner.tsx'
import messageOf from '../components/messageOf.ts'
import { useWorkspace } from '../shell/WorkspaceContext.tsx'
import type { NamedSlip, Slip } from './SlipsDialog.tsx'
import { useWorkspaceRoles } from './useWorkspaceMembers.ts'

type Props = {
  member: WorkspaceMember
  onClose: () => void
  onChanged: () => void
  onSlips: (slips: NamedSlip[]) => void
}

/**
 * Gives someone another of the organisation's roles, of those the admin's own role holds everything of. Kept in step
 * with the phone's role picker on PersonScreen.
 */
const RoleDialog = ({ member, onClose, onChanged, onSlips }: Props) => {
  const { actor, workspace } = useWorkspace()
  const { roles, error: loadError } = useWorkspaceRoles(workspace.id)
  const offered = roles ? rolesToGiveOf(actor, workspace.id, roles, member) : []
  const [roleId, setRoleId] = useState(member.role_id ?? '')
  const [error, setError] = useState<string | null>(null)
  const [isSaving, setIsSaving] = useState(false)
  const name = member.preferred_name ?? member.name ?? 'them'
  const chosen = offered.find(({ role }) => role.id === roleId)
  const isChanged = chosen !== undefined && !chosen.isCurrent

  const handleSave = async () => {
    if (!chosen || !isChanged) return
    setIsSaving(true)
    try {
      const result = await request<{ slip: Slip } | null>(`/workspaces/${workspace.id}/members/${member.id}/role`, {
        method: 'PUT',
        body: { roleId: chosen.role.id },
      })
      if (result) onSlips([{ ...result.slip, name: member.name ?? result.slip.username }])
      onChanged()
      onClose()
    } catch (saveError) {
      setError(messageOf(saveError))
      setIsSaving(false)
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose()
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Change {name}’s role</DialogTitle>
          <DialogDescription>
            Their role says what they may do in {workspace.name}. You can give the roles yours holds everything of.
          </DialogDescription>
        </DialogHeader>
        {!roles && !loadError && <Spinner />}
        {roles && offered.length === 0 && (
          <p className='text-sm text-muted-foreground'>Their role does more than yours, so you can’t change it.</p>
        )}
        {offered.length > 0 && (
          <RadioGroup aria-label='Role' value={roleId} onValueChange={setRoleId}>
            {offered.map(({ role, isDisabled }) => (
              <Label key={role.id} className='items-start font-normal'>
                <RadioGroupItem value={role.id} disabled={isDisabled} className='mt-0.5' />
                <span className='flex flex-col gap-0.5'>
                  <span className='font-medium'>{role.name}</span>
                  <span className='text-muted-foreground'>
                    {isDisabled
                      ? 'Reads every room, so it can’t go to an account someone looks after, or a suspended one.'
                      : roleDescriptionOf(role)}
                  </span>
                </span>
              </Label>
            ))}
          </RadioGroup>
        )}
        {chosen && isChanged && changesPasswordOf(member, chosen.role) && (
          <p className='text-sm text-muted-foreground'>
            Their password changes too, so you get a new slip to give them.
          </p>
        )}
        {(error ?? loadError) && <FieldError>{error ?? loadError}</FieldError>}
        <DialogFooter>
          <Button type='button' variant='outline' onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={!isChanged || isSaving} onClick={() => void handleSave()}>
            Change role
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export default RoleDialog
