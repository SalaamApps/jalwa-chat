import type { ReactNode } from 'react'

type Props = {
  title: string
  description?: string
  children?: ReactNode
}

// The card signing in and adding an account sit in, on its own page
const AuthCard = ({ title, description, children }: Props) => (
  <main className='flex min-h-dvh flex-col items-center justify-center gap-8 bg-muted/40 px-4 py-10'>
    <p className='text-lg font-semibold'>Jalwa</p>
    <div className='flex w-full max-w-sm flex-col gap-6 rounded-xl border bg-background p-6 shadow-sm'>
      <div className='flex flex-col gap-1'>
        <h1 className='text-lg font-semibold'>{title}</h1>
        {description && <p className='text-sm text-muted-foreground'>{description}</p>}
      </div>
      {children}
    </div>
  </main>
)

export default AuthCard
