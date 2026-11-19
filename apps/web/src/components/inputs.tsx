import type { ComponentProps } from 'react'

const INPUT_CLASS =
  'w-full rounded-md border border-zinc-300 bg-white px-2.5 py-1.5 text-sm placeholder:text-zinc-500 focus:border-accent-600 focus:outline-none focus:ring-1 focus:ring-accent-600 disabled:bg-zinc-50'

export const Input = ({ className = '', ...props }: ComponentProps<'input'>) => (
  <input className={`${INPUT_CLASS} ${className}`} {...props} />
)

export const Textarea = ({ className = '', ...props }: ComponentProps<'textarea'>) => (
  <textarea className={`${INPUT_CLASS} ${className}`} {...props} />
)

export const Select = ({ className = '', ...props }: ComponentProps<'select'>) => (
  <select className={`${INPUT_CLASS} ${className}`} {...props} />
)

export const Checkbox = ({ label, ...props }: ComponentProps<'input'> & { label: string }) => (
  <label className='flex items-center gap-2'>
    <input type='checkbox' className='size-4 accent-accent-600' {...props} />
    {label}
  </label>
)
