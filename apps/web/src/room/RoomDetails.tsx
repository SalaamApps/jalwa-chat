import { formatDay, formatShortWhen, formatWhen } from '@jalwa/client/dateTime'
import roomMadeWordsOf from '@jalwa/client/roomMadeWordsOf'
import { toEditableText } from '@jalwa/client/mentionText'
import { isMutedAt, MUTE_CHOICES, mutedText, NOTIFY_CHOICES } from '@jalwa/client/mutes'
import parseJsonColumn from '@jalwa/client/parseJsonColumn'
import type { RoomMemberRow } from '@jalwa/client/queries/selectRoomMembers'
import whyHereOf, { isRemovableAlone, type MemberSource } from '@jalwa/client/whyHereOf'
import { nextLabelIdsOf } from '@jalwa/client/workspaceMembers'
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
  ListTodo,
  UsersRound,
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
import { DetailsPicker, DetailsRow, DetailsSection } from '../components/DetailsRows.tsx'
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
import { Switch } from '../components/ui/switch.tsx'
import useRoomActions from '../rooms/useRoomActions.ts'
import { useWorkspace } from '../shell/WorkspaceContext.tsx'

type RoomInvite = { id: string; email: string; created_at: string }

type Page = 'details' | 'media' | 'pinned' | 'tasks'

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
  tasks: 'Open tasks',
}

/**
 * A room's details beside it, as on the phone: the person's own settings for it, its photos, files and voice notes,
 * pinned messages, open tasks, and its members. Admins also change its name, who can post, forwarding, auto-delete, the day the
 * room goes, its labels and who is in it, with why each person is there. Refusals, such as removing someone who came
 * with a label, show the backend's reason.
 */
const RoomDetails = () => {
  const navigate = useNavigate()
  const confirm = useConfirm()
  const { actor, workspace } = useWorkspace()
  const { room, members, userId, nameOf, extras, canInRoom, setPanel, jumpTo } = useRoom()
  const actions = useRoomActions(userId)
  const { preference } = useRoomPreference({ userId, roomId: room.room_id })
  const { roomLabels, peopleLabels, groups } = useLabels({
    organisationId: room.organisation_id,
    workspaceId: workspace.id,
  })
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
  // A room that hides its members sends a member only its admins and themselves
  const isHiddenFromMe = Boolean(room.members_hidden) && !canManage
  let membersTitle = members.length === 1 ? '1 member' : `${members.length} members`
  if (isHiddenFromMe) membersTitle = 'Admins'
  let membersFooter: string | undefined
  if (canManage) membersFooter = 'People who came with a label leave only when the label is taken off the room.'
  if (isHiddenFromMe) membersFooter = 'Only the room’s admins see who else is in it.'
  // For the people who run the room
  const madeWords = canManage
    ? roomMadeWordsOf(
        room.created_at,
        room.created_by_user_id ? (namesById.get(room.created_by_user_id) ?? null) : null,
      )
    : null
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

  // Those who send invites see the ones that will bring someone into the room
  const canInvite = can(actor, 'member.invite', {
    type: 'workspace',
    organisationId: room.organisation_id,
    workspaceId: workspace.id,
  })
  // Those who manage the workspace's people open a member's page, with whether they get messages
  const canSeeStatus = can(actor, 'member.list', {
    type: 'workspace',
    organisationId: room.organisation_id,
    workspaceId: workspace.id,
  })
  const [invites, setInvites] = useState<RoomInvite[]>([])
  useEffect(() => {
    if (!canInvite || room.kind === RoomKind.support) return
    let isCurrent = true
    request<{ invites: RoomInvite[] }>(`/rooms/${roomId}/invites`).then(
      (result) => {
        if (isCurrent) setInvites(result.invites)
      },
      (error: unknown) => {
        console.error('[ROOM] Could not find the room’s invites', error)
      },
    )
    return () => {
      isCurrent = false
    }
  }, [canInvite, room.kind, roomId])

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

  // Without trace, the room loses the lines saying they joined and left, as if they had never been in it
  const handleRemove = async (member: RoomMemberRow, { isQuiet = false }: { isQuiet?: boolean } = {}) => {
    const isConfirmed = await confirm({
      title: isQuiet ? `Remove ${member.name ?? 'them'} without trace?` : `Remove ${member.name ?? 'them'}?`,
      description: isQuiet
        ? 'They won’t see the room any more, unless they run the workspace, and the lines saying they joined go from the room. What they wrote stays. The activity log still records it.'
        : 'They won’t see the room any more, unless they run the workspace.',
      confirmLabel: 'Remove',
      isDestructive: true,
    })
    if (!isConfirmed) return
    const path = `/rooms/${roomId}/members/${member.user_id}${isQuiet ? '?quiet=true' : ''}`
    await changeMembers('remove them', path, { method: 'DELETE' })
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

        {page === 'tasks' && (
          <ul className='flex flex-col'>
            {extras.openTasks.map((task) => (
              <li key={task.id}>
                <button
                  type='button'
                  className='flex w-full items-start gap-3 rounded-lg px-2 py-2 text-left hover:bg-muted'
                  onClick={() => {
                    jumpTo(task.message_id)
                  }}
                >
                  <ListTodo className='mt-0.5 size-4 shrink-0 text-muted-foreground' />
                  <span className='flex min-w-0 flex-col'>
                    <span className='line-clamp-3 text-sm'>
                      {stripFormatting(toEditableText(task.content ?? '', nameOf)).trim() || 'A task'}
                    </span>
                    <span className='text-xs text-muted-foreground'>
                      {[
                        task.needs_hand_in ? 'Hand in' : 'Task',
                        task.due_at && `Due ${formatShortWhen(new Date(task.due_at), new Date())}`,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </span>
                </button>
              </li>
            ))}
            {extras.openTasks.length === 0 && (
              <li className='py-10 text-center text-sm text-muted-foreground'>No tasks are open.</li>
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
              {madeWords && (
                <p className='text-xs text-muted-foreground' data-testid='details-made'>
                  {madeWords}
                </p>
              )}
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
                    <DetailsPicker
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
                    <DetailsPicker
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
              <DetailsRow
                icon={ListTodo}
                label='Open tasks'
                detail={extras.openTasks.length > 0 ? `${extras.openTasks.length} open` : 'None'}
                onClick={() => {
                  setPage('tasks')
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
                    <DetailsPicker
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
                {room.post_permission === RoomPostPermission.admins && (
                  <DetailsRow
                    icon={UsersRound}
                    label='Hide members from each other'
                    detail='Only the room’s admins see who is in it'
                    control={
                      <Switch
                        aria-label='Hide members from each other'
                        checked={Boolean(room.members_hidden)}
                        onCheckedChange={(isChecked) => {
                          patchRoom({ membersHidden: isChecked })
                        }}
                      />
                    }
                  />
                )}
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
                      <DetailsPicker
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
                          // Another from a group that takes one replaces the one it had
                          const next = nextLabelIdsOf(
                            roomLabelIds,
                            { labelId: label.id, isOn: isChecked },
                            { labels: roomLabels, groups },
                          )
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

            <DetailsSection title={membersTitle} footer={membersFooter}>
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
                  member.has_signed_in ? null : 'Never signed in',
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
                if (isMe || !(canSeeStatus || canSetAdmin || canRemoveMember)) {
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
                      {canSeeStatus && (
                        <DropdownMenuItem
                          onSelect={() => {
                            void navigate({
                              to: '/w/$workspaceId/manage/people/$userId',
                              params: { workspaceId: workspace.id, userId: member.user_id },
                            })
                          }}
                        >
                          See their status
                        </DropdownMenuItem>
                      )}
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
                      {canRemoveMember && (
                        <DropdownMenuItem
                          variant='destructive'
                          onSelect={() => {
                            void handleRemove(member, { isQuiet: true })
                          }}
                        >
                          Remove without trace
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

            {invites.length > 0 && (
              <DetailsSection
                title='Invited, not joined yet'
                footer='They join once they accept. Withdraw an invite from People.'
              >
                {invites.map((invite) => (
                  <DetailsRow
                    key={invite.id}
                    label={invite.email}
                    detail={`Invited ${formatDay(new Date(invite.created_at))}`}
                  />
                ))}
              </DetailsSection>
            )}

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
