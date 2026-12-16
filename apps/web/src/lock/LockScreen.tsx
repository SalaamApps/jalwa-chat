import { Link } from '@tanstack/react-router'
import { Plus, Search } from 'lucide-react'
import { type SubmitEvent, useState } from 'react'

import ApiError from '../api/ApiError.ts'
import { useSession } from '../auth/SessionContext.tsx'
import InitialsAvatar from '../components/InitialsAvatar.tsx'
import { Button } from '../components/ui/button.tsx'
import { Input } from '../components/ui/input.tsx'
import { InputGroup, InputGroupAddon, InputGroupInput } from '../components/ui/input-group.tsx'
import { Label } from '../components/ui/label.tsx'

// Past this many other accounts, as in a large school, they get a search box
const SEARCH_FROM = 6

/**
 * The open account, locked: its passcode to unlock it, signing it out for a forgotten passcode, and the other accounts
 * on this computer to switch to.
 */
const LockScreen = () => {
  const { account, accounts, unlock, signOut, switchAccount } = useSession()
  const [passcode, setPasscode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [unlocking, setUnlocking] = useState(false)
  const [search, setSearch] = useState('')

  if (!account) return null
  const others = accounts.filter(($account) => $account.userId !== account.userId)
  const searchText = search.trim().toLowerCase()
  const shownOthers = others.filter(({ summary }) =>
    `${summary.name} ${summary.signsInWith}`.toLowerCase().includes(searchText),
  )

  const handleUnlock = async (event: SubmitEvent) => {
    event.preventDefault()
    setUnlocking(true)
    setError(null)
    try {
      await unlock(passcode)
    } catch (caught) {
      setPasscode('')
      setError(caught instanceof ApiError ? caught.message : 'Jalwa could not check the passcode. Try again.')
    } finally {
      setUnlocking(false)
    }
  }

  return (
    <main className='flex min-h-dvh flex-col items-center justify-center gap-8 bg-muted/40 px-4 py-10'>
      <p className='text-lg font-semibold'>Jalwa</p>

      <div className='flex w-full max-w-sm flex-col gap-6 rounded-xl border bg-background p-6 shadow-sm'>
        <div className='flex flex-col items-center gap-2 text-center'>
          <InitialsAvatar name={account.summary.name} className='size-14 text-lg' />
          <h1 className='text-base font-semibold'>{account.summary.name}</h1>
          <p className='text-sm text-muted-foreground'>{account.summary.signsInWith}</p>
        </div>

        <form className='flex flex-col gap-3' onSubmit={(event) => void handleUnlock(event)}>
          <Label htmlFor='passcode'>Passcode</Label>
          <Input
            id='passcode'
            type='password'
            inputMode='numeric'
            autoComplete='off'
            autoFocus
            required
            value={passcode}
            aria-invalid={Boolean(error)}
            onChange={(event) => {
              setPasscode(event.target.value)
            }}
          />
          {error && (
            <p role='alert' className='text-sm text-destructive'>
              {error}
            </p>
          )}
          <Button type='submit' disabled={unlocking || passcode.length === 0}>
            Unlock
          </Button>
        </form>

        <p className='text-center text-sm text-muted-foreground'>
          Forgot your passcode?{' '}
          <button type='button' className='text-primary hover:underline' onClick={() => void signOut()}>
            Sign out of this account
          </button>
        </p>
      </div>

      <div className='flex w-full max-w-sm flex-col gap-2'>
        {others.length > 0 && (
          <h2 className='px-1 text-sm font-medium text-muted-foreground'>Not {account.summary.name}?</h2>
        )}
        {others.length >= SEARCH_FROM && (
          <InputGroup>
            <InputGroupAddon>
              <Search />
            </InputGroupAddon>
            <InputGroupInput
              aria-label='Find an account'
              placeholder='Find an account'
              value={search}
              onChange={(event) => {
                setSearch(event.target.value)
              }}
            />
          </InputGroup>
        )}
        <ul className='flex max-h-80 flex-col overflow-y-auto'>
          {shownOthers.map(({ userId, summary }) => (
            <li key={userId}>
              <button
                type='button'
                className='flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-muted'
                onClick={() => void switchAccount(userId)}
              >
                <InitialsAvatar name={summary.name} className='size-9 text-xs' />
                <span className='flex min-w-0 flex-col'>
                  <span className='truncate text-sm font-medium'>{summary.name}</span>
                  <span className='truncate text-xs text-muted-foreground'>{summary.signsInWith}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
        {searchText && shownOthers.length === 0 && (
          <p className='px-2 text-sm text-muted-foreground'>No account on this computer matches.</p>
        )}
        <Button variant='ghost' className='justify-start' asChild>
          <Link to='/add-account'>
            <Plus /> Add an account
          </Link>
        </Button>
      </div>

      <p className='max-w-sm text-center text-xs text-muted-foreground'>
        Jalwa locks after 5 minutes without use, so the next person can't read your messages.
      </p>
    </main>
  )
}

export default LockScreen
