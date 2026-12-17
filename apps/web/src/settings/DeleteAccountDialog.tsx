import { ACCOUNT_DELETION_DELAY_DAYS, SIGN_IN_CODE_LENGTH } from '@jalwa/shared/limits'
import { type SyntheticEvent, useState } from 'react'

import request from '../api/request.ts'
import { useSession } from '../auth/SessionContext.tsx'
import messageOf from '../components/messageOf.ts'
import { Button } from '../components/ui/button.tsx'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog.tsx'
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from '../components/ui/field.tsx'
import { Input } from '../components/ui/input.tsx'

/**
 * Deleting their account takes a code sent to their email, so nobody else at their computer can, and happens 30 days
 * later, so signing in again before then keeps it. They're signed out everywhere at once.
 */
const DeleteAccountDialog = ({ onClose }: { onClose: () => void }) => {
  const { me, signOut } = useSession()
  const [code, setCode] = useState('')
  const [isCodeSent, setCodeSent] = useState(false)
  const [isSending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (event: SyntheticEvent) => {
    event.preventDefault()
    setSending(true)
    setError(null)
    try {
      if (!isCodeSent) {
        await request('/me/deletion/code', { method: 'POST' })
        setCodeSent(true)
        return
      }
      await request('/me/deletion', { method: 'POST', body: { code: code.trim() } })
      // Every session ended on the server, so nothing left to upload can go: no need to ask
      await signOut()
    } catch (caught) {
      setError(messageOf(caught))
    } finally {
      setSending(false)
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose()
      }}
    >
      <DialogContent className='sm:max-w-md'>
        <form className='flex flex-col gap-4' onSubmit={(event) => void handleSubmit(event)}>
          <DialogHeader>
            <DialogTitle>Delete your account?</DialogTitle>
            <DialogDescription>
              You’re signed out everywhere, and in {ACCOUNT_DELETION_DELAY_DAYS} days you leave every workspace and your
              account is deleted. Your messages stay in your rooms, shown as from “Deleted user”. Until then, sign in
              again to keep it.
            </DialogDescription>
          </DialogHeader>
          {isCodeSent && (
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor='deletion-code'>Code</FieldLabel>
                <Input
                  id='deletion-code'
                  inputMode='numeric'
                  autoComplete='one-time-code'
                  maxLength={SIGN_IN_CODE_LENGTH}
                  required
                  autoFocus
                  value={code}
                  onChange={(event) => {
                    setCode(event.target.value)
                  }}
                />
                <FieldDescription>
                  We sent a {SIGN_IN_CODE_LENGTH}-digit code to {me?.user.email}.
                </FieldDescription>
              </Field>
            </FieldGroup>
          )}
          {error && <FieldError>{error}</FieldError>}
          <DialogFooter>
            <Button type='button' variant='outline' onClick={onClose}>
              Cancel
            </Button>
            <Button type='submit' variant='destructive' disabled={isSending}>
              {isCodeSent ? 'Delete my account' : 'Email me a code'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export default DeleteAccountDialog
