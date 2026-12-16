import { useMemo } from 'react'

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../components/ui/select.tsx'

type Props = {
  id: string
  value: string
  onChange: (timeZone: string) => void
}

// Every time zone the browser knows. Browsers leave UTC out of their list, and a workspace may have been made with it.
const TimeZoneSelect = ({ id, value, onChange }: Props) => {
  const timeZones = useMemo(
    () => [...new Set([value, 'UTC', ...Intl.supportedValuesOf('timeZone')])].toSorted(),
    [value],
  )

  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger id={id} className='w-full'>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {timeZones.map((timeZone) => (
          <SelectItem key={timeZone} value={timeZone}>
            {timeZone.replaceAll('_', ' ')}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

export default TimeZoneSelect
