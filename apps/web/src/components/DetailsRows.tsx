import { cn } from 'cn'
import { ChevronRight, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select.tsx'

type SectionProps = {
  title?: string
  // Under the rows, saying what they change
  footer?: string
  children: ReactNode
}

// A group of rows in the room details or settings, as the phone's settings lists are
export const DetailsSection = ({ title, footer, children }: SectionProps) => (
  <section className='flex flex-col gap-1.5'>
    {title && <h3 className='px-1 text-xs font-medium text-muted-foreground'>{title}</h3>}
    <div className='flex flex-col divide-y overflow-hidden rounded-lg border bg-card'>{children}</div>
    {footer && <p className='px-1 text-xs text-muted-foreground'>{footer}</p>}
  </section>
)

type RowProps = {
  className?: string
  icon?: LucideIcon
  label: string
  // Muted text under the label, such as why someone is in the room
  detail?: string
  // On the right: a switch or a select
  control?: ReactNode
  isDestructive?: boolean
  // Makes the row a button that opens something, with a chevron
  onClick?: () => void
}

/** One row: an icon, its label, and either a control on the right or, with onClick, the whole row as a button. */
export const DetailsRow = ({ className, icon: Icon, label, detail, control, isDestructive, onClick }: RowProps) => {
  const body = (
    <>
      {Icon && <Icon className='size-4 shrink-0 text-muted-foreground' />}
      <span className='flex min-w-0 flex-1 flex-col'>
        <span className={cn('truncate text-sm', isDestructive && 'text-destructive')}>{label}</span>
        {detail && <span className='truncate text-xs text-muted-foreground'>{detail}</span>}
      </span>
    </>
  )
  const rowClass = cn('flex min-h-11 items-center gap-3 px-3 py-1.5 text-left', className)

  if (onClick) {
    return (
      <button type='button' className={cn(rowClass, 'hover:bg-muted focus-visible:bg-muted')} onClick={onClick}>
        {body}
        {!isDestructive && <ChevronRight className='size-4 shrink-0 text-muted-foreground' />}
      </button>
    )
  }
  return (
    <div className={rowClass}>
      {body}
      {control}
    </div>
  )
}

type PickerProps = {
  label: string
  value: string
  options: { value: string; label: string }[]
  onChange: (value: string) => void
}

/** A row's choice of a few, named by its row, for its control. */
export const DetailsPicker = ({ label, value, options, onChange }: PickerProps) => (
  <Select value={value} onValueChange={onChange}>
    <SelectTrigger size='sm' aria-label={label} className='max-w-44 border-none shadow-none'>
      <SelectValue />
    </SelectTrigger>
    <SelectContent align='end'>
      {options.map((option) => (
        <SelectItem key={option.value} value={option.value}>
          {option.label}
        </SelectItem>
      ))}
    </SelectContent>
  </Select>
)
