import { RoomKind } from '@jalwa/shared/rooms'
import useWorkspaceRooms from '@jalwa/hooks/useWorkspaceRooms'
import { useState } from 'react'

import request from '../../api/request.ts'
import Button from '../../components/Button.tsx'
import ErrorText from '../../components/ErrorText.tsx'
import { Select } from '../../components/inputs.tsx'
import Section from '../../components/Section.tsx'
import useAction from '../../components/useAction.ts'
import formatTime from '../../data/formatTime.ts'
import usePeopleNames from '@jalwa/hooks/usePeopleNames'
import { useNavigation } from '../NavigationContext.tsx'
import MessageContent from '../room/MessageContent.tsx'

type ArchiveEntry = {
  id: string
  room_name: string
  author_user_id: string
  content: string
  reason: string
  revised_by_user_id: string | null
  stored_file_ids: string[]
  created_at: string
}

const ArchiveTab = () => {
  const { workspace } = useNavigation()
  const { rooms } = useWorkspaceRooms({ workspaceId: workspace.id, kind: RoomKind.room })
  const { nameOf } = usePeopleNames(workspace.id)
  const [roomId, setRoomId] = useState('')
  const [entries, setEntries] = useState<ArchiveEntry[] | null>(null)
  const { run, busy, error } = useAction()

  const load = (beforeId?: string) =>
    run(async () => {
      const query = new URLSearchParams({ ...(roomId ? { roomId } : {}), ...(beforeId ? { beforeId } : {}) })
      const page = await request<{ entries: ArchiveEntry[] }>(`/workspaces/${workspace.id}/archive?${query.toString()}`)
      setEntries(beforeId ? [...(entries ?? []), ...page.entries] : page.entries)
    })

  const handleOpenFile = (fileId: string) =>
    run(async () => {
      const { url } = await request<{ url: string }>(`/workspaces/${workspace.id}/archive/files/${fileId}`)
      window.open(url, '_blank', 'noopener')
    })

  return (
    <Section
      title='Archive'
      description='What messages said before they were edited, deleted, expired or went with their room. Kept for the organisation’s retention period.'
      actions={
        <div className='flex gap-2'>
          <Select
            className='w-48'
            value={roomId}
            onChange={(event) => {
              setRoomId(event.target.value)
            }}
          >
            <option value=''>Every room</option>
            {rooms.map((room) => (
              <option key={room.room_id} value={room.room_id}>
                {room.name}
              </option>
            ))}
          </Select>
          <Button busy={busy} onClick={() => void load()}>
            Show archive
          </Button>
        </div>
      }
    >
      <ErrorText error={error} />
      {entries?.length === 0 && <p className='text-zinc-600'>Nothing archived.</p>}
      {entries?.map((entry) => (
        <article key={entry.id} className='border-b border-zinc-200 pb-2'>
          <p className='text-xs text-zinc-600'>
            {entry.room_name}, by {nameOf(entry.author_user_id)}, {entry.reason}
            {entry.revised_by_user_id && ` by ${nameOf(entry.revised_by_user_id)}`} {formatTime(entry.created_at)}
          </p>
          {entry.content ? (
            <MessageContent content={entry.content} nameOf={nameOf} />
          ) : (
            <p className='text-zinc-600'>No text.</p>
          )}
          {entry.stored_file_ids.map((fileId, index) => (
            <Button key={fileId} variant='ghost' onClick={() => void handleOpenFile(fileId)}>
              Open file {index + 1}
            </Button>
          ))}
        </article>
      ))}
      {entries && entries.length > 0 && (
        <div>
          <Button busy={busy} onClick={() => void load(entries.at(-1)?.id)}>
            Show older
          </Button>
        </div>
      )}
    </Section>
  )
}

export default ArchiveTab
