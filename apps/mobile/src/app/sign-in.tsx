import { EMAIL_MAX_LENGTH, SIGN_IN_CODE_LENGTH, SIGN_IN_CODE_LIFETIME_MS } from '@jalwa/shared/limits'
import { useEffect, useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { Image, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import markImage from '../../assets/images/mark.png'
import request from '../api/request.ts'
import useAction from '../api/useAction.ts'
import isPendingSignInLive from '../auth/isPendingSignInLive.ts'
import { useSession } from '../auth/SessionContext.tsx'
import { readPendingSignIn, writePendingSignIn } from '../auth/sessionStorage.ts'
import Button from '../components/Button.tsx'
import TextField from '../components/TextField.tsx'
import useTheme from '../theme/useTheme.ts'

type SignInResult = { token: string; user: { id: string } }

type Mode = 'email' | 'password'

const CODE_LIFETIME_MINUTES = SIGN_IN_CODE_LIFETIME_MS / 60_000

const ErrorText = ({ message }: { message: string | null }) => {
  const theme = useTheme()
  if (!message) return null

  return (
    <Text testID='sign-in-error' accessibilityRole='alert' style={[styles.error, { color: theme.danger }]}>
      {message}
    </Text>
  )
}

const EmailSignIn = () => {
  const { signIn } = useSession()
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
        await signIn({ token, userId: user.id })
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
        <ErrorText message={error} />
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
      <ErrorText message={error} />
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

const PasswordSignIn = () => {
  const { signIn } = useSession()
  const { control, handleSubmit } = useForm({ defaultValues: { organisation: '', username: '', password: '' } })
  const { run, fail, busy, error, waiting } = useAction()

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
        await signIn({ token, userId: user.id })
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
            label='Organisation'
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
      <ErrorText message={error} />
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

const SignInScreen = () => {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const [mode, setMode] = useState<Mode>('email')

  return (
    <KeyboardAvoidingView
      style={[styles.screen, { backgroundColor: theme.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={[styles.content, { paddingTop: insets.top + 48, paddingBottom: insets.bottom + 24 }]}
        keyboardShouldPersistTaps='handled'
      >
        <View style={styles.header}>
          <Image
            source={markImage}
            style={[styles.mark, { tintColor: theme.brand }]}
            accessibilityIgnoresInvertColors
          />
          <Text testID='welcome-title' accessibilityRole='header' style={[styles.title, { color: theme.text }]}>
            Sign in to Jalwa
          </Text>
          <Text style={[styles.lede, { color: theme.textMuted }]}>
            {mode === 'email'
              ? "We'll email you a code. There's no password to remember."
              : 'With the details on the sign-in slip from your school.'}
          </Text>
        </View>
        {mode === 'email' ? <EmailSignIn /> : <PasswordSignIn />}
        <Button
          testID='sign-in-switch-mode'
          label={mode === 'email' ? 'Sign in with a username and password' : 'Sign in with email instead'}
          variant='plain'
          onPress={() => {
            setMode(mode === 'email' ? 'password' : 'email')
          }}
        />
      </ScrollView>
    </KeyboardAvoidingView>
  )
}

export default SignInScreen

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { flexGrow: 1, width: '100%', maxWidth: 440, alignSelf: 'center', paddingHorizontal: 24, gap: 24 },
  header: { gap: 10 },
  mark: { width: 44, height: 48, marginBottom: 12 },
  title: { fontSize: 30, fontWeight: '700' },
  lede: { fontSize: 17, lineHeight: 23 },
  form: { gap: 16 },
  error: { fontSize: 15, lineHeight: 20 },
})
