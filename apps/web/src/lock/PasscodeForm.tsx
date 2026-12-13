import { type SubmitEvent, type ReactNode, useState } from 'react'

import { Button } from '../components/ui/button.tsx'
import { Checkbox } from '../components/ui/checkbox.tsx'
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from '../components/ui/field.tsx'
import { Input } from '../components/ui/input.tsx'

const PASSCODE = /^\d{6,12}$/

type Props = {
  // What the tick box says, such as "Lock Daniel's account with a passcode"
  label: string
  description: string
  submitLabel: string
  // Null when the box is unticked
  onSubmit: (passcode: string | null) => Promise<void>
  children?: ReactNode
}

/**
 * Choosing a passcode, entered twice, behind a box ticked from the start, as a computer shared by several accounts
 * should lock each. Unticked, it goes on without one.
 */
const PasscodeForm = ({ label, description, submitLabel, onSubmit, children }: Props) => {
  const [isLocking, setIsLocking] = useState(true)
  const [passcode, setPasscode] = useState('')
  const [repeated, setRepeated] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const handleSubmit = async (event: SubmitEvent) => {
    event.preventDefault()
    if (isLocking && !PASSCODE.test(passcode)) {
      setError('Use 6 to 12 digits.')
      return
    }
    if (isLocking && passcode !== repeated) {
      setError('The two passcodes are not the same.')
      return
    }

    setSaving(true)
    setError(null)
    try {
      await onSubmit(isLocking ? passcode : null)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Jalwa could not save the passcode. Try again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={(event) => void handleSubmit(event)}>
      <FieldGroup>
        <Field orientation='horizontal'>
          <Checkbox
            id='lock'
            checked={isLocking}
            onCheckedChange={(checked) => {
              setIsLocking(checked === true)
            }}
          />
          <FieldLabel htmlFor='lock'>{label}</FieldLabel>
        </Field>
        <FieldDescription>{description}</FieldDescription>
        {isLocking && (
          <>
            <Field>
              <FieldLabel htmlFor='new-passcode'>Passcode</FieldLabel>
              <Input
                id='new-passcode'
                type='password'
                inputMode='numeric'
                autoComplete='new-password'
                value={passcode}
                onChange={(event) => {
                  setPasscode(event.target.value)
                }}
              />
              <FieldDescription>6 to 12 digits. Choose one a pupil can't guess.</FieldDescription>
            </Field>
            <Field>
              <FieldLabel htmlFor='repeated-passcode'>Passcode again</FieldLabel>
              <Input
                id='repeated-passcode'
                type='password'
                inputMode='numeric'
                autoComplete='new-password'
                value={repeated}
                onChange={(event) => {
                  setRepeated(event.target.value)
                }}
              />
            </Field>
          </>
        )}
        {error && <FieldError>{error}</FieldError>}
        <div className='flex gap-2'>
          <Button type='submit' disabled={saving}>
            {submitLabel}
          </Button>
          {children}
        </div>
      </FieldGroup>
    </form>
  )
}

export default PasscodeForm
