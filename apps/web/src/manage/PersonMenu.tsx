import { memberNameOf, type WorkspaceMember } from '@jalwa/client/workspaceMembers'
import { MoreHorizontal } from 'lucide-react'

import { Button } from '../components/ui/button.tsx'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '../components/ui/dropdown-menu.tsx'
import type { NamedSlip } from './SlipsDialog.tsx'
import usePersonActions from './usePersonActions.ts'

type Props = {
  member: WorkspaceMember
  canLabel: boolean
  onLabels: () => void
  onChangeRole: () => void
  onChanged: () => void
  onSlips: (slips: NamedSlip[]) => void
}

// The menu's items, only made while it is open, so a long table doesn't work out every row's actions
const PersonMenuItems = ({ member, canLabel, onLabels, onChangeRole, onChanged, onSlips }: Props) => {
  const actions = usePersonActions(member, { onChanged, onSlips, onChangeRole })
  const safe = actions.filter((action) => !action.isDestructive)
  const destructive = actions.filter((action) => action.isDestructive)

  return (
    <>
      {canLabel && <DropdownMenuItem onSelect={onLabels}>Labels…</DropdownMenuItem>}
      {safe.map((action) => (
        <DropdownMenuItem key={action.key} onSelect={() => void action.run()}>
          {action.label}
        </DropdownMenuItem>
      ))}
      {destructive.length > 0 && (canLabel || safe.length > 0) && <DropdownMenuSeparator />}
      {destructive.map((action) => (
        <DropdownMenuItem key={action.key} variant='destructive' onSelect={() => void action.run()}>
          {action.label}
        </DropdownMenuItem>
      ))}
    </>
  )
}

// Quick fixes for a person, from their row in the table
const PersonMenu = (props: Props) => (
  <DropdownMenu>
    <DropdownMenuTrigger asChild>
      <Button variant='ghost' size='icon-sm' aria-label={`Change ${memberNameOf(props.member)}`}>
        <MoreHorizontal />
      </Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align='end'>
      <PersonMenuItems {...props} />
    </DropdownMenuContent>
  </DropdownMenu>
)

export default PersonMenu
