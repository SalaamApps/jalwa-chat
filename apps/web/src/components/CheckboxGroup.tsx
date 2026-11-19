import type { UseFormRegisterReturn } from 'react-hook-form'

import { Checkbox } from './inputs.tsx'

type Props = {
  label: string
  options: { id: string; name: string }[]
  registration: UseFormRegisterReturn
  empty?: string
}

// Several choices for one form field, which react-hook-form reads as an array of the checked ids
const CheckboxGroup = ({ label, options, registration, empty = 'None to pick from.' }: Props) => (
  <fieldset className='flex flex-col gap-1'>
    <legend className='mb-1 font-medium'>{label}</legend>
    {options.length === 0 && <p className='text-xs text-zinc-600'>{empty}</p>}
    <div className='flex max-h-40 flex-wrap gap-x-4 gap-y-1 overflow-y-auto'>
      {options.map((option) => (
        <Checkbox key={option.id} label={option.name} value={option.id} {...registration} />
      ))}
    </div>
  </fieldset>
)

export default CheckboxGroup
