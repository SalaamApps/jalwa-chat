import type { ReactNode } from 'react'

type Props = {
  title: string
  description?: string
  actions?: ReactNode
  children: ReactNode
}

const Section = ({ title, description, actions, children }: Props) => (
  <section className='flex flex-col gap-3 border-b border-zinc-200 py-5 last:border-b-0'>
    <div className='flex items-start justify-between gap-4'>
      <div>
        <h2 className='font-semibold'>{title}</h2>
        {description && <p className='mt-0.5 text-zinc-600'>{description}</p>}
      </div>
      {actions}
    </div>
    {children}
  </section>
)

export default Section
