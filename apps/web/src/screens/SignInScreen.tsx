import { useState } from 'react'
import { useForm } from 'react-hook-form'

import request from '../api/request.ts'
import { useSession } from '../auth/SessionContext.tsx'
import Button from '../components/Button.tsx'
import ErrorText from '../components/ErrorText.tsx'
import Field from '../components/Field.tsx'
import { Input } from '../components/inputs.tsx'
import useAction from '../components/useAction.ts'

type SignInResult = { token: string }

const EmailSignIn = () => {
  const { signIn } = useSession()
  const [codeSentTo, setCodeSentTo] = useState<string | null>(null)
  const { register, handleSubmit } = useForm<{ email: string; code: string }>()
  const { run, busy, error } = useAction()

  const handleSendCode = handleSubmit(({ email }) =>
    run(async () => {
      await request('/auth/sign-in-code', { method: 'POST', body: { email } })
      setCodeSentTo(email)
    }),
  )

  const handleSignIn = handleSubmit(({ email, code }) =>
    run(async () => {
      const { token } = await request<SignInResult>('/auth/sign-in', { method: 'POST', body: { email, code } })
      signIn(token)
    }),
  )

  return (
    <form className='flex flex-col gap-3' onSubmit={codeSentTo ? handleSignIn : handleSendCode}>
      <Field label='Email'>
        <Input type='email' required autoComplete='email' disabled={Boolean(codeSentTo)} {...register('email')} />
      </Field>
      {codeSentTo && (
        <Field label='Code' hint='Find it in Mailpit, at localhost:8025.'>
          <Input inputMode='numeric' required autoFocus {...register('code')} />
        </Field>
      )}
      <ErrorText error={error} />
      <div className='flex gap-2'>
        <Button type='submit' variant='primary' busy={busy}>
          {codeSentTo ? 'Sign in' : 'Email me a code'}
        </Button>
        {codeSentTo && (
          <Button
            variant='ghost'
            onClick={() => {
              setCodeSentTo(null)
            }}
          >
            Use another email
          </Button>
        )}
      </div>
    </form>
  )
}

const PasswordSignIn = () => {
  const { signIn } = useSession()
  const { register, handleSubmit } = useForm<{ organisation: string; username: string; password: string }>()
  const { run, busy, error } = useAction()

  const handleSignIn = handleSubmit((values) =>
    run(async () => {
      const { token } = await request<SignInResult>('/auth/sign-in-with-password', { method: 'POST', body: values })
      signIn(token)
    }),
  )

  return (
    <form className='flex flex-col gap-3' onSubmit={handleSignIn}>
      <Field label='Organisation handle'>
        <Input required {...register('organisation')} />
      </Field>
      <Field label='Username'>
        <Input required autoComplete='username' {...register('username')} />
      </Field>
      <Field label='Password'>
        <Input type='password' required autoComplete='current-password' {...register('password')} />
      </Field>
      <ErrorText error={error} />
      <div>
        <Button type='submit' variant='primary' busy={busy}>
          Sign in
        </Button>
      </div>
    </form>
  )
}

const SignInScreen = () => {
  const [withPassword, setWithPassword] = useState(false)

  return (
    <main className='mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-6 px-4'>
      <div>
        <h1 className='text-lg font-semibold'>Sign in to Jalwa</h1>
        <p className='text-zinc-600'>
          {withPassword ? 'With a managed account from your organisation.' : 'We email you a code. No password needed.'}
        </p>
      </div>
      {withPassword ? <PasswordSignIn /> : <EmailSignIn />}
      <button
        className='self-start text-accent-700 hover:underline'
        type='button'
        onClick={() => {
          setWithPassword(!withPassword)
        }}
      >
        {withPassword ? 'Sign in with email instead' : 'Sign in with a username and password'}
      </button>
    </main>
  )
}

export default SignInScreen
