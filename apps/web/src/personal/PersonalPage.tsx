import type { ReactNode } from 'react'

import MenuButton from '../shell/MenuButton.tsx'

type Props = {
  title: string
  description?: ReactNode
  actions?: ReactNode
  children: ReactNode
}

// The frame of Tasks, Saved, Scheduled and Settings: a title and what it is for, over a narrow column
const PersonalPage = ({ title, description, actions, children }: Props) => (
  <div className='flex-1 overflow-y-auto'>
    <div className='mx-auto flex max-w-3xl flex-col gap-5 px-4 py-4 md:px-6 md:py-6'>
      <header className='flex flex-wrap items-start gap-x-4 gap-y-2 md:items-center'>
        <MenuButton />
        <div className='min-w-0 flex-1'>
          <h1 className='text-xl font-semibold'>{title}</h1>
          {description && <p className='text-sm text-muted-foreground'>{description}</p>}
        </div>
        {actions && <div className='flex flex-wrap gap-2 max-md:w-full'>{actions}</div>}
      </header>
      {children}
    </div>
  </div>
)

export default PersonalPage
