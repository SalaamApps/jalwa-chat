import updateRoomPreference, { type UpdateRoomPreferencePayload } from '@jalwa/client/writes/updateRoomPreference'
import useClientDatabase from '@jalwa/hooks/useClientDatabase'
import useLabels from '@jalwa/hooks/useLabels'
import useReadReceipts from '@jalwa/hooks/useReadReceipts'
import useRoomPreference from '@jalwa/hooks/useRoomPreference'
import { NotificationLevel } from '@jalwa/shared/preferences'
import { RoomRole } from '@jalwa/shared/roles'
import { RoomHistory, RoomPostPermission } from '@jalwa/shared/rooms'
import { useState } from 'react'
import { useForm } from 'react-hook-form'

import { useRoom } from './RoomContext.tsx'
import request from '../../api/request.ts'
import Button from '../../components/Button.tsx'
import ErrorText from '../../components/ErrorText.tsx'
import Field from '../../components/Field.tsx'
import { Checkbox, Input, Select, Textarea } from '../../components/inputs.tsx'
import Section from '../../components/Section.tsx'
import useAction from '../../components/useAction.ts'
import formatTime from '../../data/formatTime.ts'
import parseJsonColumn from '@jalwa/client/parseJsonColumn'
import toLocalInput from '../../data/toLocalInput.ts'
import usePeopleNames from '@jalwa/hooks/usePeopleNames'
import { useNavigation } from '../NavigationContext.tsx'

type MemberSource = {
  user_id: string
  source: string
  role: string
  label_id: string | null
  from_period_id: string | null
}

type RoomForm = {
  name: string
  description: string
  postPermission: RoomPostPermission
  allowForwarding: boolean
  autoDeleteHours: string
  deleteAt: string
}

const HOUR_MS = 60 * 60 * 1000

const YourSettings = () => {
  const db = useClientDatabase()
  const { go } = useNavigation()
  const { room, userId, canInRoom } = useRoom()
  const { preference } = useRoomPreference({ userId, roomId: room.room_id })
  const { run, busy, error } = useAction()

  const write = (payload: UpdateRoomPreferencePayload) =>
    updateRoomPreference(db, { userId, roomId: room.room_id }, payload)

  const handleLeave = () =>
    run(async () => {
      await request(`/rooms/${room.room_id}/leave`, { method: 'POST' })
      go({ kind: 'start' })
    })

  const isMuted = preference?.muted_until ? new Date(preference.muted_until) > new Date() : false

  return (
    <Section title='Your settings' description='Only you see these.'>
      <Checkbox
        label='Pin to the top of your list'
        checked={Boolean(preference?.pinned)}
        onChange={(event) => void write({ isPinned: event.target.checked })}
      />
      <Checkbox
        label='Hide from your list'
        checked={Boolean(preference?.hidden)}
        onChange={(event) => void write({ isHidden: event.target.checked })}
      />
      <Checkbox
        label='Mark as unread'
        checked={Boolean(preference?.marked_unread)}
        onChange={(event) => void write({ isMarkedUnread: event.target.checked })}
      />
      <Field label='Notifications'>
        <Select
          value={preference?.notification_level ?? ''}
          onChange={(event) =>
            void write({
              notificationLevel:
                Object.values(NotificationLevel).find((level: string) => level === event.target.value) ?? null,
            })
          }
        >
          <option value=''>Your default</option>
          <option value={NotificationLevel.all}>Every message</option>
          <option value={NotificationLevel.mentions}>Mentions only</option>
          <option value={NotificationLevel.none}>Nothing</option>
        </Select>
      </Field>
      <div className='flex flex-wrap items-center gap-2'>
        {isMuted ? (
          <>
            <span className='text-zinc-600'>Muted until {formatTime(preference?.muted_until ?? null)}.</span>
            <Button onClick={() => void write({ mutedUntil: null })}>Unmute</Button>
          </>
        ) : (
          <>
            <Button onClick={() => void write({ mutedUntil: new Date(Date.now() + HOUR_MS).toISOString() })}>
              Mute for an hour
            </Button>
            <Button onClick={() => void write({ mutedUntil: new Date(Date.now() + 24 * HOUR_MS).toISOString() })}>
              Mute for a day
            </Button>
          </>
        )}
      </div>
      {room.joined && canInRoom('room.leave') ? (
        <div>
          <Button variant='danger' busy={busy} onClick={() => void handleLeave()}>
            Leave room
          </Button>
        </div>
      ) : null}
      <ErrorText error={error} />
    </Section>
  )
}

const RoomSettings = () => {
  const { room, canInRoom } = useRoom()
  const { register, handleSubmit } = useForm<RoomForm>({
    values: {
      name: room.name,
      description: room.description ?? '',
      postPermission: room.post_permission,
      allowForwarding: Boolean(room.allow_forwarding),
      autoDeleteHours: room.auto_delete_hours ? String(room.auto_delete_hours) : '',
      deleteAt: toLocalInput(room.delete_at),
    },
  })
  const { run, busy, error } = useAction()

  const handleSave = handleSubmit((values) =>
    run(() =>
      request(`/rooms/${room.room_id}`, {
        method: 'PATCH',
        body: {
          name: values.name,
          description: values.description.trim() || null,
          postPermission: values.postPermission,
          allowForwarding: values.allowForwarding,
          autoDeleteHours: values.autoDeleteHours ? Number(values.autoDeleteHours) : null,
          ...(canInRoom('room.delete')
            ? { deleteAt: values.deleteAt ? new Date(values.deleteAt).toISOString() : null }
            : {}),
        },
      }),
    ),
  )

  return (
    <Section title='Room'>
      <form className='flex flex-col gap-3' onSubmit={handleSave}>
        <Field label='Name'>
          <Input required {...register('name')} />
        </Field>
        <Field label='Description'>
          <Textarea rows={2} {...register('description')} />
        </Field>
        <Field label='Who can post'>
          <Select {...register('postPermission')}>
            <option value={RoomPostPermission.everyone}>Everyone in it</option>
            <option value={RoomPostPermission.admins}>Room admins only</option>
          </Select>
        </Field>
        <Checkbox label='Allow forwarding messages out' {...register('allowForwarding')} />
        <Field
          label='Delete messages after'
          hint='Hours. Leave empty to keep messages. Turning this on stops forwarding.'
        >
          <Input type='number' min={1} {...register('autoDeleteHours')} />
        </Field>
        {canInRoom('room.delete') && (
          <Field label='Delete the whole room on' hint='Leave empty to keep it.'>
            <Input type='datetime-local' {...register('deleteAt')} />
          </Field>
        )}
        <ErrorText error={error} />
        <div>
          <Button type='submit' variant='primary' busy={busy}>
            Save room
          </Button>
        </div>
      </form>
    </Section>
  )
}

const Members = () => {
  const { workspace } = useNavigation()
  const { room, members, userId, canInRoom } = useRoom()
  const { namesById } = usePeopleNames(workspace.id)
  const [history, setHistory] = useState<string>(RoomHistory.full)
  const { run, busy, error } = useAction()
  const memberIds = new Set(members.map((member) => member.user_id))
  const others = [...namesById].filter(([id]) => !memberIds.has(id))

  const handleAdd = (newUserId: string) =>
    run(() => request(`/rooms/${room.room_id}/members`, { method: 'POST', body: { userIds: [newUserId], history } }))
  const handleRemove = (memberId: string) =>
    run(() => request(`/rooms/${room.room_id}/members/${memberId}`, { method: 'DELETE' }))
  const handleAdmin = (memberId: string, admin: boolean) =>
    run(() => request(`/rooms/${room.room_id}/admins/${memberId}`, { method: admin ? 'PUT' : 'DELETE' }))

  return (
    <Section title={`Members (${members.length})`}>
      {canInRoom('room.add_member') && (
        <div className='flex flex-col gap-2'>
          <Select value='' onChange={(event) => event.target.value && void handleAdd(event.target.value)}>
            <option value=''>Add someone…</option>
            {others.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </Select>
          <Select
            value={history}
            onChange={(event) => {
              setHistory(event.target.value)
            }}
          >
            <option value={RoomHistory.full}>They see the whole history</option>
            <option value={RoomHistory.fromJoining}>They see messages from when they join</option>
          </Select>
          <p className='text-xs text-zinc-600'>
            Lists people this device knows. Add anyone else from Manage workspace.
          </p>
        </div>
      )}
      <ul className='flex flex-col'>
        {members.map((member) => (
          <li key={member.user_id} className='flex items-center gap-2 py-1'>
            <span className='flex-1 truncate'>
              {member.name}
              <span className='text-xs text-zinc-600'>
                {member.title && `, ${member.title}`}
                {member.role === RoomRole.admin && ', room admin'}
                {member.runs_workspace ? ', workspace admin' : ''}
              </span>
            </span>
            {canInRoom('room.set_admin') && member.user_id !== userId && (
              <Button
                variant='ghost'
                disabled={busy}
                onClick={() => void handleAdmin(member.user_id, member.role !== RoomRole.admin)}
              >
                {member.role === RoomRole.admin ? 'Remove admin' : 'Make admin'}
              </Button>
            )}
            {canInRoom('room.remove_member') && member.user_id !== userId && (
              <Button
                variant='ghost'
                className='text-red-700'
                disabled={busy}
                onClick={() => void handleRemove(member.user_id)}
              >
                Remove
              </Button>
            )}
          </li>
        ))}
      </ul>
      <ErrorText error={error} />
    </Section>
  )
}

const Labels = () => {
  const { room } = useRoom()
  const { roomLabels, peopleLabels } = useLabels({
    organisationId: room.organisation_id,
    workspaceId: room.workspace_id,
  })
  const [history, setHistory] = useState<string>(RoomHistory.full)
  const { run, error } = useAction()
  const roomLabelIds = parseJsonColumn<string[]>(room.label_ids, [])

  const handleToggleRoomLabel = (labelId: string) => {
    const labelIds = roomLabelIds.includes(labelId)
      ? roomLabelIds.filter((id) => id !== labelId)
      : [...roomLabelIds, labelId]
    return run(() => request(`/rooms/${room.room_id}/labels`, { method: 'PUT', body: { labelIds } }))
  }
  const handleAddPersonLabel = (labelId: string) =>
    run(() => request(`/rooms/${room.room_id}/person-labels`, { method: 'POST', body: { labelId, history } }))
  const handleRemovePersonLabel = (labelId: string) =>
    run(() => request(`/rooms/${room.room_id}/person-labels/${labelId}`, { method: 'DELETE' }))

  return (
    <Section title='Labels' description='Room labels sort the room. People labels bring everyone with the label in.'>
      <div className='flex flex-wrap gap-x-4 gap-y-1'>
        {roomLabels.map((label) => (
          <Checkbox
            key={label.id}
            label={label.name}
            checked={roomLabelIds.includes(label.id)}
            onChange={() => void handleToggleRoomLabel(label.id)}
          />
        ))}
      </div>
      {peopleLabels.length > 0 && (
        <div className='flex flex-col gap-2'>
          <Select value='' onChange={(event) => event.target.value && void handleAddPersonLabel(event.target.value)}>
            <option value=''>Bring in everyone labelled…</option>
            {peopleLabels.map((label) => (
              <option key={label.id} value={label.id}>
                {label.name}
              </option>
            ))}
          </Select>
          <Select
            value={history}
            onChange={(event) => {
              setHistory(event.target.value)
            }}
          >
            <option value={RoomHistory.full}>They see the whole history</option>
            <option value={RoomHistory.fromJoining}>They see messages from when they join</option>
          </Select>
          <div className='flex flex-wrap gap-1'>
            {peopleLabels.map((label) => (
              <Button key={label.id} variant='ghost' onClick={() => void handleRemovePersonLabel(label.id)}>
                Stop bringing in {label.name}
              </Button>
            ))}
          </div>
        </div>
      )}
      <ErrorText error={error} />
    </Section>
  )
}

const MemberSources = () => {
  const { room, nameOf } = useRoom()
  const [sources, setSources] = useState<MemberSource[] | null>(null)
  const { run, busy, error } = useAction()

  const handleLoad = () =>
    run(async () => {
      setSources((await request<{ sources: MemberSource[] }>(`/rooms/${room.room_id}/member-sources`)).sources)
    })

  return (
    <Section
      title='Why people are here'
      description='Each way someone is in the room: added, by label, by workspace, linked or by posting.'
      actions={
        <Button busy={busy} onClick={() => void handleLoad()}>
          {sources ? 'Reload' : 'Show'}
        </Button>
      }
    >
      {sources?.map((source) => (
        <p key={`${source.user_id}:${source.source}:${source.label_id}`}>
          {nameOf(source.user_id)}: {source.source}
          {source.role === 'admin' && ', as admin'}
          {source.from_period_id && ', from when they joined'}
        </p>
      ))}
      <ErrorText error={error} />
    </Section>
  )
}

// How far each member has read. The device subscribes to the room's receipts only while this shows.
const Receipts = () => {
  const { room, nameOf } = useRoom()
  const { receipts, newestSeq } = useReadReceipts(room.room_id)

  return (
    <Section title='Read receipts' description='Who has read up to the newest message.'>
      {receipts.length === 0 && (
        <p className='text-zinc-600'>No receipts. Broadcast rooms show them only to people who can post.</p>
      )}
      {receipts.map((receipt) => (
        <p key={receipt.user_id}>
          {nameOf(receipt.user_id)}:{' '}
          {receipt.read_seq >= newestSeq ? 'read everything' : `${newestSeq - receipt.read_seq} unread`}
        </p>
      ))}
    </Section>
  )
}

const RoomDetails = () => {
  const { setPanel, canInRoom } = useRoom()

  return (
    <>
      <header className='flex h-12 shrink-0 items-center justify-between border-b border-zinc-200 px-4'>
        <h2 className='font-semibold'>Details</h2>
        <Button
          variant='ghost'
          onClick={() => {
            setPanel(null)
          }}
        >
          Close
        </Button>
      </header>
      <div className='flex-1 overflow-y-auto px-4'>
        <YourSettings />
        {canInRoom('room.edit') && <RoomSettings />}
        <Members />
        {canInRoom('room.label') && <Labels />}
        {canInRoom('room.add_member') && <MemberSources />}
        <Receipts />
      </div>
    </>
  )
}

export default RoomDetails
