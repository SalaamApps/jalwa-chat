import type { ReactNode } from 'react'

type Props = {
  label: string
  hint?: string
  children: ReactNode
}

const Field = ({ label, hint, children }: Props) => (
  <label className='flex flex-col gap-1'>
    <span className='font-medium'>{label}</span>
    {children}
    {hint && <span className='text-xs text-zinc-600'>{hint}</span>}
  </label>
)

export default Field
