import { SIGN_IN_CODE_LENGTH } from '@jalwa/shared/limits'
import { type SyntheticEvent, useState } from 'react'
import { toast } from 'sonner'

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

// A new address to sign in with, which takes effect once the code sent to it is typed in
const EmailDialog = ({ onClose }: { onClose: () => void }) => {
  const { me, reloadMe } = useSession()
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [codeSentTo, setCodeSentTo] = useState<string | null>(null)
  const [isSending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (event: SyntheticEvent) => {
    event.preventDefault()
    setSending(true)
    setError(null)
    try {
      if (!codeSentTo) {
        await request('/me/email/code', { method: 'POST', body: { email: email.trim() } })
        setCodeSentTo(email.trim())
        return
      }
      await request('/me/email', { method: 'PUT', body: { email: codeSentTo, code: code.trim() } })
      await reloadMe()
      toast.success(`You now sign in with ${codeSentTo}`)
      onClose()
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
            <DialogTitle>Change your email</DialogTitle>
            <DialogDescription>
              {me?.user.email ? `You sign in with ${me.user.email}.` : 'You have no email to sign in with yet.'}
            </DialogDescription>
          </DialogHeader>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor='new-email'>New email</FieldLabel>
              <Input
                id='new-email'
                type='email'
                required
                autoComplete='email'
                disabled={Boolean(codeSentTo)}
                value={email}
                onChange={(event) => {
                  setEmail(event.target.value)
                }}
              />
            </Field>
            {codeSentTo && (
              <Field>
                <FieldLabel htmlFor='email-code'>Code</FieldLabel>
                <Input
                  id='email-code'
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
                  We sent a {SIGN_IN_CODE_LENGTH}-digit code to {codeSentTo}.
                </FieldDescription>
              </Field>
            )}
          </FieldGroup>
          {error && <FieldError>{error}</FieldError>}
          <DialogFooter>
            <Button type='button' variant='outline' onClick={onClose}>
              Cancel
            </Button>
            <Button type='submit' disabled={isSending}>
              {codeSentTo ? 'Change email' : 'Email me a code'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export default EmailDialog
