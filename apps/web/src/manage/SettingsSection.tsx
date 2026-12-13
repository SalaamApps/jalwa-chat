import type { ReactNode } from 'react'

type Props = {
  title: string
  description: ReactNode
  // Beside the title, such as a button that adds to the section
  actions?: ReactNode
  children?: ReactNode
}

// One part of a settings page, in a card with its title and what it does
const SettingsSection = ({ title, description, actions, children }: Props) => (
  <section className='flex flex-col gap-4 rounded-lg border p-5'>
    <div className='flex flex-wrap items-start gap-4'>
      <div className='min-w-0 flex-1'>
        <h2 className='font-semibold'>{title}</h2>
        <p className='text-sm text-muted-foreground'>{description}</p>
      </div>
      {actions}
    </div>
    {children}
  </section>
)

export default SettingsSection
