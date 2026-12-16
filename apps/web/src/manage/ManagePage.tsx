import type { ReactNode } from 'react'

import MenuButton from '../shell/MenuButton.tsx'

type Props = {
  title: string
  description?: ReactNode
  // Above the title, such as a link back to the list
  breadcrumb?: ReactNode
  // Before the title, such as a person's face
  leading?: ReactNode
  actions?: ReactNode
  children: ReactNode
}

// The frame of every manage page: its title, what it is for and its main actions, then the page
const ManagePage = ({ title, description, breadcrumb, leading, actions, children }: Props) => (
  <div className='flex-1 overflow-y-auto'>
    <div className='mx-auto flex max-w-6xl flex-col gap-6 px-4 py-4 md:px-8 md:py-6'>
      {breadcrumb}
      <header className='flex flex-wrap items-start gap-x-4 gap-y-2 md:items-center'>
        <MenuButton />
        {leading}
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

export default ManagePage
