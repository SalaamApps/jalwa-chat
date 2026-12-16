import type { SearchHas, SearchOnly } from '@jalwa/client/messageSearch'
import {
  dateChoicesOf,
  filterLabelOf,
  filtersOn,
  HAS_LABELS,
  ONLY_LABELS,
  type SearchFilter,
  type SearchFilters,
  type SearchNames,
} from '@jalwa/client/searchFilters'
import { cn } from 'cn'
import { ChevronDown, X } from 'lucide-react'
import { useState } from 'react'

import filterByKeywords from '../components/filterByKeywords.ts'
import { Button } from '../components/ui/button.tsx'
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from '../components/ui/command.tsx'
import { Popover, PopoverContent, PopoverTrigger } from '../components/ui/popover.tsx'

type Choice = { value: string; label: string }

type PillProps = {
  // What the filter is, such as "From"
  title: string
  filter: SearchFilter | null
  names: SearchNames
  choices: Choice[]
  // A box to type in, for long lists such as people
  isSearchable?: boolean
  onChoose: (value: string) => void
  onClear: () => void
}

// One filter: its title while off, or what it is set to, with a cross to take it off
const FilterPill = ({ title, filter, names, choices, isSearchable = false, onChoose, onClear }: PillProps) => {
  const [isOpen, setOpen] = useState(false)
  const label = filter ? (filterLabelOf(filter, names) ?? title) : null

  if (label) {
    return (
      <span className='flex h-7 items-center gap-1 rounded-full bg-primary/10 pr-1 pl-3 text-sm font-medium text-primary'>
        {label}
        <button
          type='button'
          aria-label={`Take off ${label}`}
          className='rounded-full p-0.5 hover:bg-primary/15'
          onClick={onClear}
        >
          <X className='size-3.5' />
        </button>
      </span>
    )
  }
  return (
    <Popover open={isOpen} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant='outline' size='sm' className='h-7 rounded-full'>
          {title}
          <ChevronDown />
        </Button>
      </PopoverTrigger>
      <PopoverContent className='w-64 p-0' align='start'>
        <Command filter={filterByKeywords}>
          {isSearchable && <CommandInput placeholder={`Search ${title.toLowerCase()}`} />}
          <CommandList>
            <CommandEmpty>Nothing matches.</CommandEmpty>
            {choices.map((choice) => (
              <CommandItem
                key={choice.value}
                value={choice.value}
                keywords={[choice.label]}
                onSelect={() => {
                  setOpen(false)
                  onChoose(choice.value)
                }}
              >
                {choice.label}
              </CommandItem>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}

type Props = {
  className?: string
  filters: SearchFilters
  names: SearchNames
  people: { userId: string; name: string }[]
  rooms: { room_id: string; name: string }[]
  roomLabels: { id: string; name: string }[]
  onChange: (filters: SearchFilters) => void
}

const HAS_CHOICES = Object.entries(HAS_LABELS).map(([value, label]) => ({ value, label }))
const ONLY_CHOICES = Object.entries(ONLY_LABELS).map(([value, label]) => ({ value, label }))

const isHas = (value: string): value is SearchHas => value in HAS_LABELS
const isOnly = (value: string): value is SearchOnly => value in ONLY_LABELS

/** What a search can be narrowed by, as the phone's filters sheet offers: who, where, what, when, a label and only. */
const SearchFilterBar = ({ className, filters, names, people, rooms, roomLabels, onChange }: Props) => {
  const dates = dateChoicesOf(names.now)
  const set = (next: Partial<SearchFilters>) => {
    onChange({ ...filters, ...next })
  }
  const pillOf = (key: keyof SearchFilters) => filtersOn(filters).find((filter) => filter.key === key) ?? null

  return (
    <div role='group' aria-label='Filters' className={cn('flex flex-wrap items-center gap-1.5', className)}>
      <FilterPill
        title='From'
        filter={pillOf('authorUserId')}
        names={names}
        choices={people.map((person) => ({ value: person.userId, label: person.name }))}
        isSearchable
        onChoose={(authorUserId) => {
          set({ authorUserId })
        }}
        onClear={() => {
          set({ authorUserId: null })
        }}
      />
      <FilterPill
        title='In'
        filter={pillOf('roomId')}
        names={names}
        choices={rooms.map((room) => ({ value: room.room_id, label: room.name }))}
        isSearchable
        onChoose={(roomId) => {
          set({ roomId })
        }}
        onClear={() => {
          set({ roomId: null })
        }}
      />
      <FilterPill
        title='Has'
        filter={pillOf('has')}
        names={names}
        choices={HAS_CHOICES}
        onChoose={(value) => {
          if (isHas(value)) set({ has: value })
        }}
        onClear={() => {
          set({ has: null })
        }}
      />
      <FilterPill
        title='Date'
        filter={pillOf('date')}
        names={names}
        choices={dates}
        onChoose={(value) => {
          const date = dates.find((choice) => choice.value === value)?.value
          if (date) set({ date })
        }}
        onClear={() => {
          set({ date: null })
        }}
      />
      {roomLabels.length > 0 && (
        <FilterPill
          title='Label'
          filter={pillOf('roomLabelId')}
          names={names}
          choices={roomLabels.map((label) => ({ value: label.id, label: label.name }))}
          onChoose={(roomLabelId) => {
            set({ roomLabelId })
          }}
          onClear={() => {
            set({ roomLabelId: null })
          }}
        />
      )}
      <FilterPill
        title='Only'
        filter={pillOf('only')}
        names={names}
        choices={ONLY_CHOICES}
        onChoose={(value) => {
          if (isOnly(value)) set({ only: value })
        }}
        onClear={() => {
          set({ only: null })
        }}
      />
    </div>
  )
}

export default SearchFilterBar
