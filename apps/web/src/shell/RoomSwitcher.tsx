import { isMutedAt } from '@jalwa/client/mutes'
import useRoomList from '@jalwa/hooks/useRoomList'
import { useNavigate } from '@tanstack/react-router'
import { defaultFilter } from 'cmdk'
import { Search } from 'lucide-react'
import { useEffect, useState } from 'react'

import InitialsAvatar from '../components/InitialsAvatar.tsx'
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '../components/ui/command.tsx'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../components/ui/dialog.tsx'
import UnreadBadges from '../rooms/UnreadBadges.tsx'

const SEARCH_VALUE = 'search-everything'

// Searching everywhere is always offered, below every room that matches, so Enter opens the best room
const filterOf = (value: string, search: string, keywords?: string[]) =>
  value === SEARCH_VALUE ? Number.MIN_VALUE : defaultFilter(value, search, keywords)

type Props = {
  userId: string
  workspaceId: string
}

/**
 * Jumps to a room by name, opened with Ctrl+K, or ⌘K on a Mac, from anywhere in the workspace. Rooms hidden from the
 * list are here too, as the way back to one. What is typed can also be searched for everywhere.
 */
const RoomSwitcher = ({ userId, workspaceId }: Props) => {
  const navigate = useNavigate()
  const { data: rooms } = useRoomList({ userId, workspaceId })
  const [isOpen, setOpen] = useState(false)
  const [typed, setTyped] = useState('')
  const now = new Date()

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'k' || event.altKey || event.shiftKey) return
      event.preventDefault()
      setTyped('')
      setOpen((wasOpen) => !wasOpen)
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [])

  const handleOpenRoom = (roomId: string) => {
    setOpen(false)
    void navigate({ to: '/w/$workspaceId/rooms/$roomId', params: { workspaceId, roomId } })
  }
  const handleSearch = () => {
    setOpen(false)
    void navigate({ to: '/w/$workspaceId/search', params: { workspaceId }, search: { q: typed.trim() || undefined } })
  }

  return (
    <Dialog open={isOpen} onOpenChange={setOpen}>
      <DialogContent className='top-1/3 translate-y-0 overflow-hidden p-0' showCloseButton={false}>
        <DialogHeader className='sr-only'>
          <DialogTitle>Jump to a room</DialogTitle>
          <DialogDescription>Type a room’s name, then press Enter.</DialogDescription>
        </DialogHeader>
        <Command filter={filterOf}>
          <CommandInput placeholder='Jump to a room' value={typed} onValueChange={setTyped} />
          <CommandList>
            <CommandEmpty>No room by that name.</CommandEmpty>
            <CommandGroup heading='Rooms'>
              {rooms.map((room) => (
                <CommandItem
                  key={room.room_id}
                  value={`${room.name} ${room.room_id}`}
                  onSelect={() => {
                    handleOpenRoom(room.room_id)
                  }}
                >
                  <InitialsAvatar name={room.name} className='size-6 text-[0.6rem]' />
                  <span className='min-w-0 flex-1 truncate'>{room.name}</span>
                  {Boolean(room.hidden) && <span className='text-xs text-muted-foreground'>Hidden</span>}
                  <UnreadBadges
                    unread={room.unread}
                    isMentioned={Boolean(room.mentioned)}
                    isMarkedUnread={Boolean(room.marked_unread)}
                    isMuted={isMutedAt(room, now)}
                  />
                </CommandItem>
              ))}
            </CommandGroup>
            {/* Mounted and enabled throughout, as cmdk would otherwise select it over the best room when it changes */}
            <CommandGroup heading='Search'>
              <CommandItem value={SEARCH_VALUE} onSelect={handleSearch}>
                <Search />
                {typed.trim() ? `Search everything for “${typed.trim()}”` : 'Search everything'}
              </CommandItem>
            </CommandGroup>
          </CommandList>
        </Command>
      </DialogContent>
    </Dialog>
  )
}

export default RoomSwitcher
