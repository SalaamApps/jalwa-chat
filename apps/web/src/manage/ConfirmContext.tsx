import { createContext, type ReactNode, useCallback, useContext, useMemo, useState } from 'react'

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '../components/ui/alert-dialog.tsx'

export type Confirmation = {
  title: string
  // What will happen, such as "They leave every room in it."
  description: string
  confirmLabel: string
  isDestructive?: boolean
}

type Asked = Confirmation & { resolve: (isConfirmed: boolean) => void }

const ConfirmContext = createContext<((confirmation: Confirmation) => Promise<boolean>) | null>(null)

/**
 * One dialog for the manage pages to ask before a serious change, saying what it does. A table row's menu asks through
 * it too, so 2,000 rows don't each hold a dialog.
 */
export const ConfirmProvider = ({ children }: { children: ReactNode }) => {
  const [asked, setAsked] = useState<Asked | null>(null)

  const confirm = useCallback(
    (confirmation: Confirmation) =>
      new Promise<boolean>((resolve) => {
        setAsked({ ...confirmation, resolve })
      }),
    [],
  )

  const answer = (isConfirmed: boolean) => {
    asked?.resolve(isConfirmed)
    setAsked(null)
  }

  const value = useMemo(() => confirm, [confirm])

  return (
    <ConfirmContext value={value}>
      {children}
      <AlertDialog
        open={asked !== null}
        onOpenChange={(isOpen) => {
          if (!isOpen) answer(false)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{asked?.title}</AlertDialogTitle>
            <AlertDialogDescription>{asked?.description}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant={asked?.isDestructive ? 'destructive' : 'default'}
              onClick={() => {
                answer(true)
              }}
            >
              {asked?.confirmLabel}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </ConfirmContext>
  )
}

export const useConfirm = () => {
  const confirm = useContext(ConfirmContext)
  if (!confirm) throw new Error('useConfirm needs a ConfirmProvider')
  return confirm
}
