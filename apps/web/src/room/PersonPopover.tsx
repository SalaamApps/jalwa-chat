import colorOfPerson from '@jalwa/client/colorOfPerson'
import { type MemberDevices, seenCheckOf, type StatusCheck } from '@jalwa/client/memberDevices'
import parseJsonColumn from '@jalwa/client/parseJsonColumn'
import personFactsOf from '@jalwa/client/personFactsOf'
import useLabels from '@jalwa/hooks/useLabels'
import can from '@jalwa/shared/permissions/can'
import { Link } from '@tanstack/react-router'
import type { ReactNode } from 'react'

import InitialsAvatar from '../components/InitialsAvatar.tsx'
import { Popover, PopoverContent, PopoverTrigger } from '../components/ui/popover.tsx'
import useRequest from '../components/useRequest.ts'
import { useWorkspace } from '../shell/WorkspaceContext.tsx'
import { useRoom } from './RoomContext.tsx'

const TONE_CLASSES = {
  good: 'text-success',
  warning: 'text-warning',
  bad: 'text-destructive',
} satisfies Record<StatusCheck['tone'], string>

type Props = {
  userId: string
  // The name or avatar that opens it, as a button
  children: ReactNode
  label: string
}

// When a phone of theirs last opened Jalwa, coloured by how long ago, read when the card opens
const LastSeen = ({ workspaceId, userId }: { workspaceId: string; userId: string }) => {
  const { data } = useRequest<MemberDevices>(`/workspaces/${workspaceId}/members/${userId}/devices`)
  if (!data) return null

  const check = seenCheckOf(data.devices)
  return (
    <p data-testid='person-last-seen' className={TONE_CLASSES[check.tone]}>
      {check.detail}
    </p>
  )
}

const PersonCard = ({ userId }: { userId: string }) => {
  const { room, membersById, nameOf } = useRoom()
  const { actor, workspace } = useWorkspace()
  const { peopleLabels } = useLabels({ organisationId: room.organisation_id, workspaceId: workspace.id })
  const member = membersById.get(userId)
  const name = nameOf(userId)
  const labelIds = parseJsonColumn<string[]>(member?.label_ids ?? null, [])
  const labels = peopleLabels.filter((label) => labelIds.includes(label.id))
  const canSeeStatus = can(actor, 'member.list', {
    type: 'workspace',
    organisationId: room.organisation_id,
    workspaceId: workspace.id,
  })

  const facts = personFactsOf(member)

  return (
    <div data-testid='person-card' className='flex flex-col gap-1'>
      <div className='flex items-center gap-3'>
        <InitialsAvatar name={name} color={colorOfPerson(userId)} />
        <div className='min-w-0'>
          <p className='truncate font-semibold'>{name}</p>
          {member?.title && <p className='truncate text-muted-foreground'>{member.title}</p>}
        </div>
      </div>
      {labels.length > 0 && (
        <ul className='flex flex-wrap gap-1' aria-label='Labels'>
          {labels.map((label) => (
            <li key={label.id} className='flex items-center gap-1 rounded border px-1.5 text-xs text-muted-foreground'>
              <span aria-hidden className='size-2 rounded-full' style={{ backgroundColor: label.color ?? undefined }} />
              {label.name}
            </li>
          ))}
        </ul>
      )}
      {facts.map((fact) => (
        <p key={fact} className='text-muted-foreground'>
          {fact}
        </p>
      ))}
      {canSeeStatus && (
        <>
          {/* "Never signed in" already says they have no phone */}
          {member?.has_signed_in !== 0 && <LastSeen workspaceId={workspace.id} userId={userId} />}
          <Link
            to='/w/$workspaceId/manage/people/$userId'
            params={{ workspaceId: workspace.id, userId }}
            className='font-medium text-primary hover:underline'
          >
            See their status
          </Link>
        </>
      )}
    </div>
  )
}

/**
 * Someone who wrote in the room, opened from their name or avatar: their title, labels, role and when they joined. Admins
 * also see when they last opened Jalwa; everyone else doesn't, so members can't watch each other.
 */
const PersonPopover = ({ userId, children, label }: Props) => (
  <Popover>
    <PopoverTrigger aria-label={label} className='cursor-pointer self-start rounded-sm text-left'>
      {children}
    </PopoverTrigger>
    <PopoverContent align='start'>
      <PersonCard userId={userId} />
    </PopoverContent>
  </Popover>
)

export default PersonPopover
