import { PASSWORD_MIN_LENGTH } from '@jalwa/shared/limits'
import { type SubmitEvent, useState } from 'react'

import ApiError from '../api/ApiError.ts'
import request from '../api/request.ts'
import { Button } from '../components/ui/button.tsx'
import { Input } from '../components/ui/input.tsx'
import { Label } from '../components/ui/label.tsx'
import AuthCard from './AuthCard.tsx'
import { useSession } from './SessionContext.tsx'

/**
 * Before anything else, someone signed in with the password on a sign-in slip chooses their own, as the admin who
 * printed the slip knows that one.
 */
const ChoosePasswordScreen = () => {
  const { reloadMe, signOut } = useSession()
  const [password, setPassword] = useState('')
  const [repeated, setRepeated] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const handleSubmit = async (event: SubmitEvent) => {
    event.preventDefault()
    if (password !== repeated) {
      setError('The two passwords are not the same.')
      return
    }
    setSaving(true)
    setError(null)
    try {
      await request('/me/password', { method: 'PUT', body: { password } })
      await reloadMe()
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Jalwa could not save the password. Try again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <AuthCard
      title='Choose your password'
      description='You signed in with the password on your sign-in slip. Choose your own to use from now on.'
    >
      <form className='flex flex-col gap-3' onSubmit={(event) => void handleSubmit(event)}>
        <Label htmlFor='new-password'>New password</Label>
        <Input
          id='new-password'
          type='password'
          autoComplete='new-password'
          autoFocus
          required
          minLength={PASSWORD_MIN_LENGTH}
          value={password}
          aria-describedby='new-password-hint'
          onChange={(event) => {
            setPassword(event.target.value)
          }}
        />
        <p id='new-password-hint' className='text-sm text-muted-foreground'>
          At least {PASSWORD_MIN_LENGTH} characters.
        </p>
        <Label htmlFor='repeat-password'>Type it again</Label>
        <Input
          id='repeat-password'
          type='password'
          autoComplete='new-password'
          required
          value={repeated}
          aria-invalid={Boolean(error)}
          onChange={(event) => {
            setRepeated(event.target.value)
          }}
        />
        {error && (
          <p role='alert' className='text-sm text-destructive'>
            {error}
          </p>
        )}
        <Button type='submit' disabled={saving || password.length < PASSWORD_MIN_LENGTH}>
          Save password
        </Button>
      </form>
      <button type='button' className='text-sm text-primary hover:underline' onClick={() => void signOut()}>
        Sign out
      </button>
    </AuthCard>
  )
}

export default ChoosePasswordScreen
