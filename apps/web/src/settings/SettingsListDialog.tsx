import type { ReactNode } from 'react'

import { Button } from '../components/ui/button.tsx'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../components/ui/dialog.tsx'

export type SettingsListRow = {
  key: string
  label: string
  detail?: string
  // What the row's button does, such as "Unmute"
  actionLabel: string
  onAction: () => void
}

type Props = {
  title: string
  description: string
  // Shown while there are no rows
  empty: ReactNode
  rows: SettingsListRow[]
  onClose: () => void
}

// One of the settings' lists, such as the muted rooms, each row with the one thing that can be done to it
const SettingsListDialog = ({ title, description, empty, rows, onClose }: Props) => (
  <Dialog
    open
    onOpenChange={(isOpen) => {
      if (!isOpen) onClose()
    }}
  >
    <DialogContent className='sm:max-w-md'>
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{description}</DialogDescription>
      </DialogHeader>
      {rows.length === 0 ? (
        <p className='text-sm text-muted-foreground'>{empty}</p>
      ) : (
        <ul className='-mx-1 flex max-h-96 flex-col divide-y overflow-y-auto'>
          {rows.map((row) => (
            <li key={row.key} className='flex items-center gap-3 px-1 py-2'>
              <span className='flex min-w-0 flex-1 flex-col'>
                <span className='truncate text-sm'>{row.label}</span>
                {row.detail && <span className='truncate text-xs text-muted-foreground'>{row.detail}</span>}
              </span>
              <Button
                variant='outline'
                size='sm'
                aria-label={`${row.actionLabel}: ${row.label}`}
                onClick={row.onAction}
              >
                {row.actionLabel}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </DialogContent>
  </Dialog>
)

export default SettingsListDialog
