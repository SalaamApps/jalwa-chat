import { EMAIL_MAX_LENGTH, SIGN_IN_CODE_LENGTH, SIGN_IN_CODE_LIFETIME_MS } from '@jalwa/shared/limits'
import type { SignInSlip } from '@jalwa/shared/signInSlips'
import * as SecureStore from 'expo-secure-store'
import { useEffect, useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { StyleSheet, View } from 'react-native'

import { clearHeldSlip, useHeldSlip } from './heldSlip.ts'
import isPendingSignInLive from './isPendingSignInLive.ts'
import { readPendingSignIn, type Session, writePendingSignIn } from './sessionStorage.ts'
import SlipScanner from './SlipScanner.tsx'
import request from '../api/request.ts'
import useAction from '../api/useAction.ts'
import Button from '../components/Button.tsx'
import ErrorText from '../components/ErrorText.tsx'
import FormScreen from '../components/FormScreen.tsx'
import TextField from '../components/TextField.tsx'
import safetyKeyOf from '../start/safetyReminder.ts'

type SignInResult = { token: string; user: { id: string } }

type Mode = 'email' | 'password'

type FormProps = { onSignedIn: (session: Session) => Promise<void> }

const CODE_LIFETIME_MINUTES = SIGN_IN_CODE_LIFETIME_MS / 60_000

const EmailSignIn = ({ onSignedIn }: FormProps) => {
  const [codeSentTo, setCodeSentTo] = useState<string | null>(null)
  const { control, handleSubmit, setValue } = useForm({ defaultValues: { email: '', code: '' } })
  const { run, fail, busy, error, waiting } = useAction()

  // Back on the code step if the app closed while someone fetched their code from their email
  useEffect(() => {
    const restore = async () => {
      const pending = await readPendingSignIn()
      if (!isPendingSignInLive(pending, Date.now())) return

      setValue('email', pending.email)
      setCodeSentTo(pending.email)
    }
    void restore()
  }, [setValue])

  const handleSendCode = handleSubmit(
    ({ email }) =>
      run(async () => {
        const address = email.trim()
        await request('/auth/sign-in-code', { method: 'POST', body: { email: address } })
        await writePendingSignIn({ email: address, sentAt: Date.now() })
        setValue('code', '')
        setCodeSentTo(address)
      }),
    () => {
      fail('Type your email address.')
    },
  )

  const handleSignIn = handleSubmit(
    ({ code }) =>
      run(async () => {
        if (!codeSentTo) return
        const { token, user } = await request<SignInResult>('/auth/sign-in', {
          method: 'POST',
          body: { email: codeSentTo, code },
        })
        await writePendingSignIn(null)
        await onSignedIn({ token, userId: user.id })
      }),
    () => {
      fail(`Type the ${SIGN_IN_CODE_LENGTH}-digit code from the email.`)
    },
  )

  const handleUseAnotherEmail = () => {
    setCodeSentTo(null)
    void writePendingSignIn(null)
  }

  if (!codeSentTo) {
    return (
      <View style={styles.form}>
        <Controller
          control={control}
          name='email'
          rules={{ required: true }}
          render={({ field }) => (
            <TextField
              testID='sign-in-email'
              label='Email address'
              value={field.value}
              autoCapitalize='none'
              autoComplete='email'
              autoCorrect={false}
              keyboardType='email-address'
              textContentType='emailAddress'
              returnKeyType='send'
              maxLength={EMAIL_MAX_LENGTH}
              onChangeText={field.onChange}
              onBlur={field.onBlur}
              onSubmitEditing={() => void handleSendCode()}
            />
          )}
        />
        <ErrorText testID='sign-in-error' message={error} />
        <Button
          testID='sign-in-send-code'
          label='Email me a code'
          busy={busy}
          disabled={waiting}
          onPress={() => void handleSendCode()}
        />
      </View>
    )
  }

  return (
    <View style={styles.form}>
      <Controller
        control={control}
        name='code'
        rules={{ required: true, minLength: SIGN_IN_CODE_LENGTH }}
        render={({ field }) => (
          <TextField
            testID='sign-in-code'
            label='Code'
            hint={`We sent a ${SIGN_IN_CODE_LENGTH}-digit code to ${codeSentTo}. It works for ${CODE_LIFETIME_MINUTES} minutes.`}
            value={field.value}
            autoComplete='one-time-code'
            textContentType='oneTimeCode'
            keyboardType='number-pad'
            maxLength={SIGN_IN_CODE_LENGTH}
            autoFocus
            onChangeText={(text) => {
              field.onChange(text)
              // A pasted or suggested code signs in straight away, unless a try is running or must wait
              if (text.length === SIGN_IN_CODE_LENGTH && !busy && !waiting) void handleSignIn()
            }}
            onBlur={field.onBlur}
          />
        )}
      />
      <ErrorText testID='sign-in-error' message={error} />
      <Button
        testID='sign-in-submit'
        label='Sign in'
        busy={busy}
        disabled={waiting}
        onPress={() => void handleSignIn()}
      />
      <Button
        testID='sign-in-resend'
        label='Send a new code'
        variant='plain'
        disabled={busy || waiting}
        onPress={() => void handleSendCode()}
      />
      <Button
        testID='sign-in-other-email'
        label='Use another email address'
        variant='plain'
        disabled={busy}
        onPress={handleUseAnotherEmail}
      />
    </View>
  )
}

// A slip from a link fills the form, to check before signing in
const PasswordSignIn = ({ onSignedIn, slip }: FormProps & { slip: SignInSlip | null }) => {
  const { control, handleSubmit, setValue } = useForm({
    defaultValues: slip ?? { organisation: '', username: '', password: '' },
  })
  const { run, fail, busy, error, waiting } = useAction()
  const [isScanning, setScanning] = useState(false)

  const handleScanned = (scanned: SignInSlip) => {
    setValue('organisation', scanned.organisation)
    setValue('username', scanned.username)
    setValue('password', scanned.password)
    setScanning(false)
  }

  const handleSignIn = handleSubmit(
    (values) =>
      run(async () => {
        const { token, user } = await request<SignInResult>('/auth/sign-in-with-password', {
          method: 'POST',
          body: {
            organisation: values.organisation.trim(),
            username: values.username.trim(),
            password: values.password,
          },
        })
        // Only managed accounts have a password. Replies from its notifications wait until it sees the safety reminder
        const safetyKey = safetyKeyOf(user.id)
        if ((await SecureStore.getItemAsync(safetyKey)) !== 'true') await SecureStore.setItemAsync(safetyKey, 'false')
        await onSignedIn({ token, userId: user.id })
      }),
    () => {
      fail('Type the organisation, username and password from your sign-in slip.')
    },
  )

  return (
    <View style={styles.form}>
      <Controller
        control={control}
        name='organisation'
        rules={{ required: true }}
        render={({ field }) => (
          <TextField
            testID='sign-in-organisation'
            label='Organisation handle'
            hint='As it is on your sign-in slip, such as greenfield.'
            value={field.value}
            autoCapitalize='none'
            autoCorrect={false}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
          />
        )}
      />
      <Controller
        control={control}
        name='username'
        rules={{ required: true }}
        render={({ field }) => (
          <TextField
            testID='sign-in-username'
            label='Username'
            value={field.value}
            autoCapitalize='none'
            autoComplete='username'
            autoCorrect={false}
            textContentType='username'
            onChangeText={field.onChange}
            onBlur={field.onBlur}
          />
        )}
      />
      <Controller
        control={control}
        name='password'
        rules={{ required: true }}
        render={({ field }) => (
          <TextField
            testID='sign-in-password'
            label='Password'
            value={field.value}
            autoCapitalize='none'
            autoComplete='current-password'
            autoCorrect={false}
            secureTextEntry
            textContentType='password'
            returnKeyType='go'
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            onSubmitEditing={() => void handleSignIn()}
          />
        )}
      />
      <ErrorText testID='sign-in-error' message={error} />
      <Button
        testID='sign-in-scan'
        label='Scan the QR on your slip'
        variant='plain'
        onPress={() => {
          setScanning(true)
        }}
      />
      <SlipScanner
        visible={isScanning}
        onScanned={handleScanned}
        onClose={() => {
          setScanning(false)
        }}
      />
      <Button
        testID='sign-in-submit'
        label='Sign in'
        busy={busy}
        disabled={waiting}
        onPress={() => void handleSignIn()}
      />
    </View>
  )
}

const ledeOf = (mode: Mode, hasSlip: boolean) => {
  if (mode === 'email') return "We'll email you a code. There's no password to remember."
  return hasSlip
    ? 'Check these are the details on the sign-in slip, then sign in.'
    : 'With the details on your sign-in slip.'
}

type Props = FormProps & {
  title: string
  // Offered when signing in is optional, as when adding an account
  onCancel?: () => void
}

/**
 * Signing in with an email code or a managed account's slip: on Welcome, and as Add an account once someone is
 * signed in.
 */
const SignIn = ({ title, onSignedIn, onCancel }: Props) => {
  const slip = useHeldSlip()
  const [mode, setMode] = useState<Mode>(slip ? 'password' : 'email')

  // A slip's link, such as its QR scanned with the phone's camera, opens the slip's form filled in
  useEffect(() => {
    if (slip) setMode('password')
  }, [slip])

  const handleSignedIn = async (session: Session) => {
    await onSignedIn(session)
    clearHeldSlip()
  }

  return (
    <FormScreen titleTestID='welcome-title' title={title} lede={ledeOf(mode, slip !== null)}>
      {mode === 'email' ? (
        <EmailSignIn onSignedIn={handleSignedIn} />
      ) : (
        <PasswordSignIn key={slip?.password} slip={slip} onSignedIn={handleSignedIn} />
      )}
      <Button
        testID='sign-in-switch-mode'
        label={mode === 'email' ? 'Sign in with a username and password' : 'Sign in with email instead'}
        variant='plain'
        onPress={() => {
          clearHeldSlip()
          setMode(mode === 'email' ? 'password' : 'email')
        }}
      />
      {onCancel && (
        <Button
          testID='sign-in-cancel'
          label='Cancel'
          variant='plain'
          onPress={() => {
            clearHeldSlip()
            onCancel()
          }}
        />
      )}
    </FormScreen>
  )
}

export default SignIn

const styles = StyleSheet.create({
  form: { gap: 16 },
})
