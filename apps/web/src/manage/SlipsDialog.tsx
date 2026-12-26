import { slipLinkOf } from '@jalwa/shared/signInSlips'
import { Printer } from 'lucide-react'
import { createPortal } from 'react-dom'

import QrCode from '../components/QrCode.tsx'
import { Button } from '../components/ui/button.tsx'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog.tsx'
import { LINK_URL } from '../settings.ts'
import { useConfirm } from '../components/ConfirmContext.tsx'

export type Slip = { organisation: string; username: string; password: string }
export type NamedSlip = Slip & { name: string }

const SlipCard = ({ slip }: { slip: NamedSlip }) => (
  <div className='flex break-inside-avoid items-center gap-4 rounded-lg border p-4 print:border-black'>
    <QrCode
      className='size-28 shrink-0'
      value={slipLinkOf(slip, LINK_URL)}
      label={`QR code to sign in as ${slip.username}, to scan with the phone they will use`}
    />
    <dl className='grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm'>
      <dt className='col-span-2 text-base font-semibold'>{slip.name}</dt>
      <dt className='text-muted-foreground'>Organisation handle</dt>
      <dd className='font-mono'>{slip.organisation}</dd>
      <dt className='text-muted-foreground'>Username</dt>
      <dd className='font-mono'>{slip.username}</dd>
      <dt className='text-muted-foreground'>Password</dt>
      <dd className='font-mono'>{slip.password}</dd>
    </dl>
  </div>
)

type Props = {
  slips: NamedSlip[]
  onClose: () => void
}

/**
 * Sign-in slips, shown once, as the backend keeps only a hash of each password: to copy, or print with a QR each that
 * opens the app with the sign-in filled in. Closing asks first, as the passwords can't be shown again.
 */
const SlipsDialog = ({ slips, onClose }: Props) => {
  const confirm = useConfirm()

  const handleOpenChange = async (isOpen: boolean) => {
    if (isOpen) return
    const isConfirmed = await confirm({
      title: 'Close the slips?',
      description: 'The passwords can’t be shown again. You would have to reset them to make new slips.',
      confirmLabel: 'Close',
    })
    if (isConfirmed) onClose()
  }

  return (
    <>
      <Dialog open={slips.length > 0} onOpenChange={(isOpen) => void handleOpenChange(isOpen)}>
        <DialogContent className='sm:max-w-2xl'>
          <DialogHeader>
            <DialogTitle>{slips.length === 1 ? 'Sign-in slip' : `${slips.length} sign-in slips`}</DialogTitle>
            <DialogDescription>
              Print or copy {slips.length === 1 ? 'it' : 'them'} now: the passwords are shown only once.
            </DialogDescription>
          </DialogHeader>
          <div className='flex max-h-[60vh] flex-col gap-3 overflow-y-auto'>
            {slips.map((slip) => (
              <SlipCard key={slip.username} slip={slip} />
            ))}
          </div>
          <DialogFooter>
            <Button
              variant='outline'
              onClick={() => {
                window.print()
              }}
            >
              <Printer /> Print
            </Button>
            <Button
              onClick={() => {
                void handleOpenChange(false)
              }}
            >
              Done
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {slips.length > 0 &&
        createPortal(
          <div className='print-only hidden grid-cols-2 gap-4 p-4 print:grid'>
            {slips.map((slip) => (
              <SlipCard key={slip.username} slip={slip} />
            ))}
          </div>,
          document.body,
        )}
    </>
  )
}

export default SlipsDialog
