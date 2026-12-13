import type { ReactNode } from 'react'

type Props = {
  title: string
  description?: ReactNode
  actions?: ReactNode
  children: ReactNode
}

// The frame of Tasks, Saved, Scheduled and Settings: a title and what it is for, over a narrow column
const PersonalPage = ({ title, description, actions, children }: Props) => (
  <div className='flex-1 overflow-y-auto'>
    <div className='mx-auto flex max-w-3xl flex-col gap-5 px-6 py-6'>
      <header className='flex flex-wrap items-center gap-x-4 gap-y-2'>
        <div className='min-w-0 flex-1'>
          <h1 className='text-xl font-semibold'>{title}</h1>
          {description && <p className='text-sm text-muted-foreground'>{description}</p>}
        </div>
        {actions && <div className='flex flex-wrap gap-2'>{actions}</div>}
      </header>
      {children}
    </div>
  </div>
)

export default PersonalPage
