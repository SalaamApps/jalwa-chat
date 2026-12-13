import { formatWhen } from '@jalwa/client/dateTime'
import { toEditableText } from '@jalwa/client/mentionText'
import { isMutedAt, MUTE_CHOICES, mutedText, NOTIFY_CHOICES } from '@jalwa/client/mutes'
import parseJsonColumn from '@jalwa/client/parseJsonColumn'
import type { RoomMemberRow } from '@jalwa/client/queries/selectRoomMembers'
import whyHereOf, { isRemovableAlone, type MemberSource } from '@jalwa/client/whyHereOf'
import useLabels from '@jalwa/hooks/useLabels'
import usePeopleNames from '@jalwa/hooks/usePeopleNames'
import useRoomPreference from '@jalwa/hooks/useRoomPreference'
import { stripFormatting } from '@jalwa/shared/formatting'
import can from '@jalwa/shared/permissions/can'
import { NotificationLevel } from '@jalwa/shared/preferences'
import { RoomRole } from '@jalwa/shared/roles'
import { RoomKind, RoomPostPermission } from '@jalwa/shared/rooms'
import { useNavigate } from '@tanstack/react-router'
import {
  ArrowLeft,
  Bell,
  BellOff,
  CalendarX,
  EyeOff,
  Forward,
  Images,
  LogOut,
  Megaphone,
  Pencil,
  Pin,
  Tags,
  Timer,
  UserPlus,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'

import AddMembersDialog from './AddMembersDialog.tsx'
import { DetailsRow, DetailsSection } from './DetailsRows.tsx'
import LabelMembersDialog from './LabelMembersDialog.tsx'
import { useRoom } from './RoomContext.tsx'
import RoomDeleteAtDialog from './RoomDeleteAtDialog.tsx'
import RoomEditDialog from './RoomEditDialog.tsx'
import RoomMedia from './RoomMedia.tsx'
import request from '../api/request.ts'
import { useConfirm } from '../components/ConfirmContext.tsx'
import InitialsAvatar from '../components/InitialsAvatar.tsx'
import messageOf from '../components/messageOf.ts'
import { Button } from '../components/ui/button.tsx'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '../components/ui/dropdown-menu.tsx'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../components/ui/select.tsx'
import { Switch } from '../components/ui/switch.tsx'
import useRoomActions from '../rooms/useRoomActions.ts'
import { useNavigation } from '../screens/NavigationContext.tsx'

type Page = 'details' | 'media' | 'pinned'

type Dialog = 'edit' | 'delete-at' | 'add' | 'label' | null

type Change = { method: 'POST' | 'PUT' | 'PATCH' | 'DELETE'; body?: unknown }

// How long messages last before they go, as admins choose it; any other length shows as its hours
const AUTO_DELETE_CHOICES = [
  { hours: 0, label: 'Never' },
  { hours: 24, label: 'After a day' },
  { hours: 7 * 24, label: 'After a week' },
  { hours: 30 * 24, label: 'After 30 days' },
  { hours: 90 * 24, label: 'After 90 days' },
]

// The members listed before Show all
const MEMBERS_SHOWN = 50

const PAGE_TITLES: Record<Page, string> = {
  details: 'Room details',
  media: 'Photos, files and voice notes',
  pinned: 'Pinned messages',
}

type PickerProps = {
  label: string
  value: string
  options: { value: string; label: string }[]
  onChange: (value: string) => void
}

// A row's choice of a few, named by its row
const Picker = ({ label, value, options, onChange }: PickerProps) => (
  <Select value={value} onValueChange={onChange}>
    <SelectTrigger size='sm' aria-label={label} className='max-w-44 border-none shadow-none'>
      <SelectValue />
    </SelectTrigger>
    <SelectContent align='end'>
      {options.map((option) => (
        <SelectItem key={option.value} value={option.value}>
          {option.label}
        </SelectItem>
      ))}
    </SelectContent>
  </Select>
)

/**
 * A room's details beside it, as on the phone: the person's own settings for it, its photos, files and voice notes,
 * pinned messages, and its members. Admins also change its name, who can post, forwarding, auto-delete, the day the
 * room goes, its labels and who is in it, with why each person is there. Refusals, such as removing someone who came
 * with a label, show the backend's reason.
 */
const RoomDetails = () => {
  const navigate = useNavigate()
  const confirm = useConfirm()
  const { actor, workspace } = useNavigation()
  const { room, members, userId, nameOf, extras, canInRoom, setPanel, jumpTo } = useRoom()
  const actions = useRoomActions(userId)
  const { preference } = useRoomPreference({ userId, roomId: room.room_id })
  const { roomLabels, peopleLabels } = useLabels({ organisationId: room.organisation_id, workspaceId: workspace.id })
  const { namesById } = usePeopleNames(workspace.id)
  const [page, setPage] = useState<Page>('details')
  const [dialog, setDialog] = useState<Dialog>(null)
  const [sources, setSources] = useState<MemberSource[]>([])
  // The room's labels as the admin last set them, as the room's own change only once the change syncs back
  const [labelIds, setLabelIds] = useState<string[] | null>(null)
  const [isAllMembersShown, setAllMembersShown] = useState(false)
  // Each load of why people are here is numbered, so a slow earlier one never replaces a later one
  const sourcesLoad = useRef(0)
  const roomId = room.room_id
  const canManage = canInRoom('room.add_member')
  // Bringing in everyone with a label is a workspace admin's, as it changes who the label reaches
  const canManageLabels = can(actor, 'label.manage', {
    type: 'workspace',
    organisationId: room.organisation_id,
    workspaceId: workspace.id,
  })

  const loadSources = useCallback(async () => {
    if (!canManage) return
    const load = ++sourcesLoad.current
    try {
      const result = await request<{ sources: MemberSource[] }>(`/rooms/${roomId}/member-sources`)
      if (load === sourcesLoad.current) setSources(result.sources)
    } catch (error) {
      console.error('[ROOM] Could not find why people are here', error)
    }
  }, [canManage, roomId])

  // Only admins who change who is in the room see why each person is there
  useEffect(() => {
    void loadSources()
  }, [loadSources])

  // A change to the room: the backend's refusal, such as for someone who came with a label, is said plainly
  const change = async (what: string, path: string, init: Change) => {
    try {
      await request(path, init)
      return true
    } catch (error) {
      console.error(`[ROOM] Could not ${what}`, error)
      toast.error(`Couldn’t ${what}`, { description: messageOf(error) })
      return false
    }
  }
  const patchRoom = (body: Record<string, unknown>) => {
    void change('change the room', `/rooms/${roomId}`, { method: 'PATCH', body })
  }
  // A change to who is in the room, after which why each is there is read again
  const changeMembers = async (what: string, path: string, init: Change) => {
    if (await change(what, path, init)) await loadSources()
  }

  const handleLeave = async () => {
    const isConfirmed = await confirm({
      title: `Leave ${room.name}?`,
      description: 'You won’t see its messages any more.',
      confirmLabel: 'Leave',
      isDestructive: true,
    })
    if (!isConfirmed) return
    if (!(await change('leave the room', `/rooms/${roomId}/leave`, { method: 'POST' }))) return
    await navigate({ to: '/w/$workspaceId', params: { workspaceId: workspace.id } })
  }

  const handleRemove = async (member: RoomMemberRow) => {
    const isConfirmed = await confirm({
      title: `Remove ${member.name ?? 'them'}?`,
      description: 'They won’t see the room any more.',
      confirmLabel: 'Remove',
      isDestructive: true,
    })
    if (!isConfirmed) return
    await changeMembers('remove them', `/rooms/${roomId}/members/${member.user_id}`, { method: 'DELETE' })
  }

  const now = new Date()
  const isSupport = room.kind === RoomKind.support
  const roomLabelIds = labelIds ?? parseJsonColumn<string[]>(room.label_ids, [])
  const labelsById = new Map([...roomLabels, ...peopleLabels].map((label) => [label.id, label]))
  const labelNameOf = (labelId: string) => labelsById.get(labelId)?.name ?? 'a'
  const isMuted = preference ? isMutedAt(preference, now) : false
  // What the sidebar's room actions need of a room, which they share with its menu
  const listRoom = { room_id: roomId, newest_seq: null, marked_unread: preference?.marked_unread ?? null }
  const muteValue = isMuted ? 'muted' : 'off'
  const attachments = [...extras.attachmentsByMessage.values()].flat()
  const autoDelete = room.auto_delete_hours ?? 0
  const autoDeleteChoices = AUTO_DELETE_CHOICES.some((choice) => choice.hours === autoDelete)
    ? AUTO_DELETE_CHOICES
    : [...AUTO_DELETE_CHOICES, { hours: autoDelete, label: `After ${autoDelete} hours` }]
  const sorted = members.toSorted(
    (a, b) =>
      Number(b.role === RoomRole.admin) - Number(a.role === RoomRole.admin) ||
      (a.name ?? '').localeCompare(b.name ?? ''),
  )
  // Thousands of rows are slow to draw and nobody reads them all, so the rest are a click away
  const shownMembers = isAllMembersShown ? sorted : sorted.slice(0, MEMBERS_SHOWN)
  // Grouped once, as a big room has thousands of sources and members
  const sourcesByUser = Map.groupBy(sources, (source) => source.user_id)
  const memberIds = new Set(members.map((member) => member.user_id))
  const canSetAdmin = canInRoom('room.set_admin')
  const canRemove = canInRoom('room.remove_member')

  return (
    <>
      <header className='flex h-14 shrink-0 items-center gap-1 border-b px-2'>
        {page !== 'details' && (
          <Button
            variant='ghost'
            size='icon-sm'
            aria-label='Back to the room details'
            onClick={() => {
              setPage('details')
            }}
          >
            <ArrowLeft />
          </Button>
        )}
        <h2 className='min-w-0 flex-1 truncate px-2 font-semibold'>{PAGE_TITLES[page]}</h2>
        <Button
          variant='ghost'
          size='icon-sm'
          aria-label='Close the room details'
          onClick={() => {
            setPanel(null)
          }}
        >
          <X />
        </Button>
      </header>

      <div className='flex-1 overflow-y-auto p-4'>
        {page === 'media' && <RoomMedia />}

        {page === 'pinned' && (
          <ul className='flex flex-col'>
            {extras.pinned.map((pinned) => (
              <li key={pinned.id}>
                <button
                  type='button'
                  className='flex w-full items-start gap-3 rounded-lg px-2 py-2 text-left hover:bg-muted'
                  onClick={() => {
                    jumpTo(pinned.id)
                  }}
                >
                  <Pin className='mt-0.5 size-4 shrink-0 text-muted-foreground' />
                  <span className='line-clamp-3 text-sm'>
                    {stripFormatting(toEditableText(pinned.content, nameOf)).trim() || 'A message'}
                  </span>
                </button>
              </li>
            ))}
            {extras.pinned.length === 0 && (
              <li className='py-10 text-center text-sm text-muted-foreground'>Nothing is pinned.</li>
            )}
          </ul>
        )}

        {page === 'details' && (
          <div className='flex flex-col gap-6'>
            <div className='flex flex-col items-center gap-1.5 text-center'>
              <InitialsAvatar name={room.name} className='size-16 text-xl' />
              <p className='mt-1 text-lg font-semibold' data-testid='details-name'>
                {room.name}
              </p>
              {room.description && <p className='text-sm text-muted-foreground'>{room.description}</p>}
              {roomLabelIds.length > 0 && (
                <ul className='flex flex-wrap justify-center gap-1' aria-label='Labels'>
                  {roomLabelIds.flatMap((labelId) => {
                    const label = labelsById.get(labelId)
                    if (!label) return []
                    return (
                      <li
                        key={label.id}
                        className='rounded-full px-2 py-0.5 text-xs font-medium'
                        style={{
                          color: label.color ?? undefined,
                          backgroundColor: `color-mix(in oklab, ${label.color ?? 'var(--muted-foreground)'} 14%, transparent)`,
                        }}
                      >
                        {label.name}
                      </li>
                    )
                  })}
                </ul>
              )}
            </div>

            {room.joined && (
              <DetailsSection title='Your settings' footer='Only you see these.'>
                <DetailsRow
                  icon={Bell}
                  label='Notify me about'
                  control={
                    <Picker
                      label='Notify me about'
                      value={preference?.notification_level ?? 'default'}
                      options={NOTIFY_CHOICES.map((choice) => ({
                        label: choice.label,
                        value: choice.level ?? 'default',
                      }))}
                      onChange={(value) => {
                        actions.setNotificationLevel(
                          listRoom,
                          Object.values(NotificationLevel).find((level: string) => level === value) ?? null,
                        )
                      }}
                    />
                  }
                />
                <DetailsRow
                  icon={BellOff}
                  label='Mute'
                  control={
                    <Picker
                      label='Mute'
                      value={muteValue}
                      options={[
                        { label: isMuted ? mutedText(preference?.muted_until ?? '', now) : 'Off', value: muteValue },
                        // Off is already the choice when not muted
                        ...(isMuted ? [{ label: 'Unmute', value: 'off' }] : []),
                        ...MUTE_CHOICES.map((choice) => ({ label: choice.label, value: choice.key })),
                      ]}
                      onChange={(value) => {
                        if (value === 'off' && isMuted) actions.muteUntil(listRoom, null)
                        const choice = MUTE_CHOICES.find((each) => each.key === value)
                        if (choice) actions.muteUntil(listRoom, choice.until())
                      }}
                    />
                  }
                />
                <DetailsRow
                  icon={Pin}
                  label='Pin to the top of my list'
                  control={
                    <Switch
                      aria-label='Pin to the top of my list'
                      checked={Boolean(preference?.pinned)}
                      onCheckedChange={(isChecked) => {
                        actions.setPinned(listRoom, isChecked)
                      }}
                    />
                  }
                />
                <DetailsRow
                  icon={EyeOff}
                  label='Hide from my list'
                  control={
                    <Switch
                      aria-label='Hide from my list'
                      checked={Boolean(preference?.hidden)}
                      onCheckedChange={(isChecked) => {
                        actions.setHidden(listRoom, isChecked)
                      }}
                    />
                  }
                />
              </DetailsSection>
            )}

            <DetailsSection title='In this room'>
              <DetailsRow
                icon={Images}
                label='Photos, files and voice notes'
                detail={attachments.length > 0 ? `${attachments.length} so far` : 'None yet'}
                onClick={() => {
                  setPage('media')
                }}
              />
              <DetailsRow
                icon={Pin}
                label='Pinned messages'
                detail={extras.pinned.length > 0 ? `${extras.pinned.length} pinned` : 'None'}
                onClick={() => {
                  setPage('pinned')
                }}
              />
            </DetailsSection>

            {canInRoom('room.edit') && (
              <DetailsSection title='Room' footer='Deleting messages after a time turns forwarding off.'>
                <DetailsRow
                  icon={Pencil}
                  label='Name and description'
                  detail={room.name}
                  onClick={() => {
                    setDialog('edit')
                  }}
                />
                <DetailsRow
                  icon={Megaphone}
                  label='Who can post'
                  control={
                    <Picker
                      label='Who can post'
                      value={room.post_permission}
                      options={[
                        { label: 'Everyone in it', value: RoomPostPermission.everyone },
                        { label: 'Room admins only', value: RoomPostPermission.admins },
                      ]}
                      onChange={(value) => {
                        patchRoom({ postPermission: value })
                      }}
                    />
                  }
                />
                <DetailsRow
                  icon={Forward}
                  label='Allow forwarding'
                  control={
                    <Switch
                      aria-label='Allow forwarding'
                      checked={Boolean(room.allow_forwarding)}
                      onCheckedChange={(isChecked) => {
                        patchRoom({ allowForwarding: isChecked })
                      }}
                    />
                  }
                />
                {/* A support room keeps its messages, and lasts as long as the person it's with */}
                {!isSupport && (
                  <DetailsRow
                    icon={Timer}
                    label='Delete messages'
                    control={
                      <Picker
                        label='Delete messages'
                        value={String(autoDelete)}
                        options={autoDeleteChoices.map((choice) => ({
                          label: choice.label,
                          value: String(choice.hours),
                        }))}
                        onChange={(value) => {
                          patchRoom({ autoDeleteHours: Number(value) || null })
                        }}
                      />
                    }
                  />
                )}
                {canInRoom('room.delete') && !isSupport && (
                  <DetailsRow
                    icon={CalendarX}
                    label='Delete the room on a day'
                    detail={room.delete_at ? `Goes ${formatWhen(new Date(room.delete_at), now)}` : 'Never'}
                    onClick={() => {
                      setDialog('delete-at')
                    }}
                  />
                )}
              </DetailsSection>
            )}

            {canInRoom('room.label') && roomLabels.length > 0 && (
              <DetailsSection title='Labels' footer='Room labels sort everyone’s room list into groups.'>
                {roomLabels.map((label) => (
                  <DetailsRow
                    key={label.id}
                    label={label.name}
                    control={
                      <Switch
                        aria-label={label.name}
                        checked={roomLabelIds.includes(label.id)}
                        onCheckedChange={(isChecked) => {
                          const next = isChecked
                            ? [...roomLabelIds, label.id]
                            : roomLabelIds.filter((id) => id !== label.id)
                          setLabelIds(next)
                          void change('change the labels', `/rooms/${roomId}/labels`, {
                            method: 'PUT',
                            body: { labelIds: next },
                          })
                        }}
                      />
                    }
                  />
                ))}
              </DetailsSection>
            )}

            <DetailsSection
              title={members.length === 1 ? '1 member' : `${members.length} members`}
              footer={
                canManage ? 'People who came with a label leave only when the label is taken off the room.' : undefined
              }
            >
              {canManage && (
                <DetailsRow
                  icon={UserPlus}
                  label='Add people'
                  onClick={() => {
                    setDialog('add')
                  }}
                />
              )}
              {canManage && canManageLabels && !isSupport && peopleLabels.length > 0 && (
                <DetailsRow
                  icon={Tags}
                  label='Bring in everyone with a label'
                  onClick={() => {
                    setDialog('label')
                  }}
                />
              )}
              {shownMembers.map((member) => {
                const isMe = member.user_id === userId
                const ownName = member.name ? `${member.name} (you)` : 'You'
                const name = isMe ? ownName : (member.name ?? 'Someone')
                const detail = [
                  member.title,
                  member.role === RoomRole.admin ? 'Room admin' : null,
                  whyHereOf(sourcesByUser.get(member.user_id) ?? [], member.user_id, { labelNameOf, nameOf }),
                ]
                  .filter(Boolean)
                  .join(' · ')
                // Removing is refused for someone who came with a label, the workspace or a link, so it isn't offered
                const canRemoveMember = canRemove && isRemovableAlone(sources, member.user_id)
                const row = (
                  <>
                    <InitialsAvatar name={member.name ?? 'Someone'} className='size-8 text-xs' />
                    <span className='flex min-w-0 flex-1 flex-col'>
                      <span className='truncate text-sm'>{name}</span>
                      {detail && <span className='truncate text-xs text-muted-foreground'>{detail}</span>}
                    </span>
                  </>
                )
                if (isMe || !(canSetAdmin || canRemoveMember)) {
                  return (
                    <div key={member.user_id} className='flex min-h-11 items-center gap-3 px-3 py-1.5'>
                      {row}
                    </div>
                  )
                }
                return (
                  <DropdownMenu key={member.user_id}>
                    <DropdownMenuTrigger
                      aria-label={`Change ${member.name ?? 'them'}`}
                      className='flex min-h-11 items-center gap-3 px-3 py-1.5 text-left outline-none hover:bg-muted focus-visible:bg-muted data-[state=open]:bg-muted'
                    >
                      {row}
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align='end' className='min-w-52'>
                      <DropdownMenuLabel>{member.name}</DropdownMenuLabel>
                      {canSetAdmin && (
                        <DropdownMenuItem
                          onSelect={() => {
                            void changeMembers('change their role', `/rooms/${roomId}/admins/${member.user_id}`, {
                              method: member.role === RoomRole.admin ? 'DELETE' : 'PUT',
                            })
                          }}
                        >
                          {member.role === RoomRole.admin ? 'Stop being a room admin' : 'Make room admin'}
                        </DropdownMenuItem>
                      )}
                      {canRemoveMember && (
                        <DropdownMenuItem
                          variant='destructive'
                          onSelect={() => {
                            void handleRemove(member)
                          }}
                        >
                          Remove from the room
                        </DropdownMenuItem>
                      )}
                    </DropdownMenuContent>
                  </DropdownMenu>
                )
              })}
              {shownMembers.length < sorted.length && (
                <DetailsRow
                  label={`Show all ${sorted.length}`}
                  onClick={() => {
                    setAllMembersShown(true)
                  }}
                />
              )}
            </DetailsSection>

            {room.joined && canInRoom('room.leave') && (
              <DetailsSection>
                <DetailsRow icon={LogOut} label='Leave room' isDestructive onClick={() => void handleLeave()} />
              </DetailsSection>
            )}
          </div>
        )}
      </div>

      {dialog === 'edit' && (
        <RoomEditDialog
          name={room.name}
          description={room.description}
          onSave={(name, description) => {
            patchRoom({ name, description })
            setDialog(null)
          }}
          onClose={() => {
            setDialog(null)
          }}
        />
      )}
      {dialog === 'delete-at' && (
        <RoomDeleteAtDialog
          deleteAt={room.delete_at}
          onSave={(deleteAt) => {
            patchRoom({ deleteAt: deleteAt?.toISOString() ?? null })
            setDialog(null)
          }}
          onClose={() => {
            setDialog(null)
          }}
        />
      )}
      {dialog === 'add' && (
        <AddMembersDialog
          workspaceId={workspace.id}
          canListWorkspace={can(actor, 'member.list', {
            type: 'workspace',
            organisationId: room.organisation_id,
            workspaceId: workspace.id,
          })}
          knownNamesById={namesById}
          memberIds={memberIds}
          onAdd={(personId, history) => {
            void changeMembers('add them', `/rooms/${roomId}/members`, {
              method: 'POST',
              body: { userIds: [personId], history },
            })
          }}
          onClose={() => {
            setDialog(null)
          }}
        />
      )}
      {dialog === 'label' && (
        <LabelMembersDialog
          labels={peopleLabels}
          isBroughtIn={(labelId) => sources.some((source) => source.label_id === labelId)}
          onBringIn={(labelId, history) => {
            void changeMembers('bring them in', `/rooms/${roomId}/person-labels`, {
              method: 'POST',
              body: { labelId, history },
            })
          }}
          onStop={(labelId) => {
            void changeMembers('take the label off', `/rooms/${roomId}/person-labels/${labelId}`, {
              method: 'DELETE',
            })
          }}
          onClose={() => {
            setDialog(null)
          }}
        />
      )}
    </>
  )
}

export default RoomDetails
