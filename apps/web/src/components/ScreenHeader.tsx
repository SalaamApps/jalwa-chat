import type { ReactNode } from 'react'

type Props = {
  title: string
  description?: string
  children?: ReactNode
}

// The title bar every full-width screen starts with
const ScreenHeader = ({ title, description, children }: Props) => (
  <header className='flex h-12 shrink-0 items-center justify-between gap-4 border-b border-zinc-200 px-6'>
    <div className='min-w-0'>
      <h1 className='truncate font-semibold'>{title}</h1>
      {description && <p className='truncate text-xs text-zinc-600'>{description}</p>}
    </div>
    {children}
  </header>
)

export default ScreenHeader
