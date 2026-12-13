import { Plus, X } from 'lucide-react'
import { useId, useState } from 'react'

import filterByKeywords from './filterByKeywords.ts'
import { Badge } from './ui/badge.tsx'
import { Button } from './ui/button.tsx'
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from './ui/command.tsx'
import { Popover, PopoverContent, PopoverTrigger } from './ui/popover.tsx'

type Option = { id: string; name: string }

type Props = {
  label: string
  // What Add says, such as "Add a label"
  addLabel: string
  options: Option[]
  value: string[]
  onChange: (ids: string[]) => void
}

// Several of a list, such as labels or rooms: the chosen ones as chips, and a searchable list to add from
const MultiPicker = ({ label, addLabel, options, value, onChange }: Props) => {
  const [isOpen, setIsOpen] = useState(false)
  const labelId = useId()
  const nameOf = new Map(options.map((option) => [option.id, option.name]))
  const left = options.filter((option) => !value.includes(option.id))

  return (
    <div role='group' aria-labelledby={labelId} className='flex flex-col gap-2'>
      <span id={labelId} className='text-sm font-medium'>
        {label}
      </span>
      <div className='flex flex-wrap items-center gap-1.5'>
        {value.map((id) => (
          <Badge key={id} variant='secondary' className='gap-1 pr-1'>
            {nameOf.get(id) ?? 'Gone'}
            <button
              type='button'
              aria-label={`Remove ${nameOf.get(id) ?? 'it'}`}
              className='rounded-full p-0.5 hover:bg-background'
              onClick={() => {
                onChange(value.filter(($id) => $id !== id))
              }}
            >
              <X className='size-3' />
            </button>
          </Badge>
        ))}
        <Popover open={isOpen} onOpenChange={setIsOpen}>
          <PopoverTrigger asChild>
            <Button type='button' variant='outline' size='sm' disabled={left.length === 0}>
              <Plus /> {addLabel}
            </Button>
          </PopoverTrigger>
          <PopoverContent className='w-64 p-0' align='start'>
            <Command filter={filterByKeywords}>
              <CommandInput placeholder='Search' />
              <CommandList>
                <CommandEmpty>Nothing matches.</CommandEmpty>
                {left.map((option) => (
                  <CommandItem
                    key={option.id}
                    value={option.id}
                    keywords={[option.name]}
                    onSelect={() => {
                      onChange([...value, option.id])
                      setIsOpen(false)
                    }}
                  >
                    {option.name}
                  </CommandItem>
                ))}
              </CommandList>
            </Command>
          </PopoverContent>
        </Popover>
      </div>
    </div>
  )
}

export default MultiPicker
