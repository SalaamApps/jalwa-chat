import { useState } from 'react'

import ApiError from '../api/ApiError.ts'
import request from '../api/request.ts'
import { Button } from '../components/ui/button.tsx'
import AuthCard from './AuthCard.tsx'
import { useSession } from './SessionContext.tsx'

/**
 * Before anything else, someone who asked to delete their account and signed in again within the 30 days chooses to
 * keep it, or signs out and lets it go on the day.
 */
const KeepAccountScreen = ({ deletionDueAt }: { deletionDueAt: string }) => {
  const { reloadMe, signOut } = useSession()
  const [error, setError] = useState<string | null>(null)
  const [keeping, setKeeping] = useState(false)
  const day = new Date(deletionDueAt).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })

  const handleKeep = async () => {
    setKeeping(true)
    setError(null)
    try {
      await request('/me/deletion', { method: 'DELETE' })
      await reloadMe()
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Jalwa could not keep your account. Try again.')
    } finally {
      setKeeping(false)
    }
  }

  return (
    <AuthCard
      title='Your account will be deleted'
      description={`You asked to delete your account, so it goes on ${day}. Keep it to carry on using Jalwa as before.`}
    >
      {error && (
        <p role='alert' className='text-sm text-destructive'>
          {error}
        </p>
      )}
      <Button disabled={keeping} onClick={() => void handleKeep()}>
        Keep my account
      </Button>
      <button type='button' className='text-sm text-primary hover:underline' onClick={() => void signOut()}>
        Sign out and let it be deleted
      </button>
    </AuthCard>
  )
}

export default KeepAccountScreen
