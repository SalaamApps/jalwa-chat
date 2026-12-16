import type { SuggestedTime } from '@jalwa/client/dateTime'
import { cn } from 'cn'

import toLocalInput from '../data/toLocalInput.ts'
import { Input } from './ui/input.tsx'

type Props = {
  className?: string
  id: string
  value: Date | null
  // Quick picks above the field, such as In an hour, as on the phone
  suggestions: SuggestedTime[]
  onChange: (value: Date | null) => void
}

/** A day and time, picked from the suggestions or typed, which must still be to come. */
const WhenField = ({ className, id, value, suggestions, onChange }: Props) => (
  <div className={cn('flex flex-col gap-2', className)}>
    <div className='flex flex-wrap gap-1.5'>
      {suggestions.map((suggestion) => {
        const isChosen = value?.getTime() === suggestion.time.getTime()
        return (
          <button
            key={suggestion.label}
            type='button'
            aria-pressed={isChosen}
            className={cn(
              'rounded-full border px-3 py-1 text-xs font-medium',
              isChosen ? 'border-primary bg-primary text-primary-foreground' : 'hover:bg-muted',
            )}
            onClick={() => {
              onChange(suggestion.time)
            }}
          >
            {suggestion.label}
          </button>
        )
      })}
    </div>
    <Input
      id={id}
      type='datetime-local'
      className='w-auto self-start'
      value={value ? toLocalInput(value.toISOString()) : ''}
      onChange={(event) => {
        onChange(event.target.value ? new Date(event.target.value) : null)
      }}
    />
    {value && value <= new Date() && <p className='text-xs text-destructive'>Pick a time still to come.</p>}
  </div>
)

export default WhenField
