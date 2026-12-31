import { useState } from 'react'

import InitialsAvatar from '../components/InitialsAvatar.tsx'
import { Checkbox } from '../components/ui/checkbox.tsx'
import { Input } from '../components/ui/input.tsx'
import { useRoom } from './RoomContext.tsx'

type Props = {
  value: string[]
  onChange: (userIds: string[]) => void
}

/** The room's members, the person first as "You", to tick who a task or poll asks, with a search over their names. */
const ChosenPeopleField = ({ value, onChange }: Props) => {
  const { members, userId } = useRoom()
  const [search, setSearch] = useState('')
  const shown = members
    .filter((member) => (member.name ?? '').toLowerCase().includes(search.trim().toLowerCase()))
    .toSorted((a, b) => Number(b.user_id === userId) - Number(a.user_id === userId))

  return (
    <>
      <Input
        aria-label='Search people'
        placeholder='Search people'
        value={search}
        onChange={(event) => {
          setSearch(event.target.value)
        }}
      />
      <ul className='-mx-1 flex max-h-56 flex-col overflow-y-auto'>
        {shown.map((member) => {
          const isChosen = value.includes(member.user_id)
          return (
            <li key={member.user_id}>
              <label className='flex items-center gap-3 rounded-lg px-1 py-1.5 hover:bg-muted'>
                <Checkbox
                  checked={isChosen}
                  onCheckedChange={() => {
                    onChange(
                      isChosen ? value.filter((personId) => personId !== member.user_id) : [...value, member.user_id],
                    )
                  }}
                />
                <InitialsAvatar name={member.name ?? ''} className='size-7 text-[10px]' />
                <span className='truncate'>{member.user_id === userId ? 'You' : (member.name ?? 'Someone')}</span>
              </label>
            </li>
          )
        })}
      </ul>
    </>
  )
}

export default ChosenPeopleField
