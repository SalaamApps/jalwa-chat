import { SIGN_IN_CODE_LENGTH } from '@jalwa/shared/limits'
import type { SignInSlip } from '@jalwa/shared/signInSlips'
import { useState } from 'react'
import { useForm } from 'react-hook-form'

import request from '../api/request.ts'
import { Button } from '../components/ui/button.tsx'
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from '../components/ui/field.tsx'
import { Input } from '../components/ui/input.tsx'
import useAction from '../components/useAction.ts'

type Props = {
  // A sign-in slip from a QR, filling in the username and password form
  slip?: SignInSlip | null
  onSignedIn: (token: string) => Promise<void>
}

type SignInResult = { token: string }

/**
 * Signing in with an email address and the code sent to it, or with the username and password of a managed account
 * from its organisation.
 */
const SignInForm = ({ slip = null, onSignedIn }: Props) => {
  const [withPassword, setWithPassword] = useState(Boolean(slip))

  return (
    <div className='flex flex-col gap-4'>
      {withPassword ? <PasswordSignIn slip={slip} onSignedIn={onSignedIn} /> : <EmailSignIn onSignedIn={onSignedIn} />}
      <Button
        variant='link'
        className='self-start px-0'
        onClick={() => {
          setWithPassword(!withPassword)
        }}
      >
        {withPassword ? 'Sign in with email instead' : 'Sign in with a username and password'}
      </Button>
    </div>
  )
}

export default SignInForm

const EmailSignIn = ({ onSignedIn }: Pick<Props, 'onSignedIn'>) => {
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
      await onSignedIn(token)
    }),
  )

  return (
    <form onSubmit={(event) => void (codeSentTo ? handleSignIn(event) : handleSendCode(event))}>
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor='email'>Email</FieldLabel>
          <Input
            id='email'
            type='email'
            required
            autoComplete='email'
            disabled={Boolean(codeSentTo)}
            {...register('email')}
          />
        </Field>
        {codeSentTo && (
          <Field>
            <FieldLabel htmlFor='code'>Code</FieldLabel>
            <Input
              id='code'
              inputMode='numeric'
              autoComplete='one-time-code'
              maxLength={SIGN_IN_CODE_LENGTH}
              required
              autoFocus
              {...register('code')}
            />
            <FieldDescription>
              We sent a {SIGN_IN_CODE_LENGTH}-digit code to {codeSentTo}.
            </FieldDescription>
          </Field>
        )}
        {error && <FieldError>{error}</FieldError>}
        <div className='flex gap-2'>
          <Button type='submit' disabled={busy}>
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
      </FieldGroup>
    </form>
  )
}

type PasswordForm = { organisation: string; username: string; password: string }

const PasswordSignIn = ({ slip, onSignedIn }: Props) => {
  const { register, handleSubmit } = useForm<PasswordForm>({ defaultValues: slip ?? undefined })
  const { run, busy, error } = useAction()

  const handleSignIn = handleSubmit((values) =>
    run(async () => {
      const { token } = await request<SignInResult>('/auth/sign-in-with-password', { method: 'POST', body: values })
      await onSignedIn(token)
    }),
  )

  return (
    <form onSubmit={(event) => void handleSignIn(event)}>
      <FieldGroup>
        {slip && (
          <FieldDescription>These come from a sign-in slip. Check they are yours, then sign in.</FieldDescription>
        )}
        <Field>
          <FieldLabel htmlFor='organisation'>Organisation handle</FieldLabel>
          <Input id='organisation' required autoCapitalize='none' {...register('organisation')} />
          <FieldDescription>The short name your school gave you, such as greenfield.</FieldDescription>
        </Field>
        <Field>
          <FieldLabel htmlFor='username'>Username</FieldLabel>
          <Input id='username' required autoComplete='username' autoCapitalize='none' {...register('username')} />
        </Field>
        <Field>
          <FieldLabel htmlFor='password'>Password</FieldLabel>
          <Input id='password' type='password' required autoComplete='current-password' {...register('password')} />
        </Field>
        {error && <FieldError>{error}</FieldError>}
        <div>
          <Button type='submit' disabled={busy}>
            Sign in
          </Button>
        </div>
      </FieldGroup>
    </form>
  )
}
