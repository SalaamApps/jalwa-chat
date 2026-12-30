import { ACCOUNT_DELETION_DELAY_DAYS } from '@jalwa/shared/limits'
import { useRouter } from 'expo-router'
import { useState } from 'react'
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import useAction from '../api/useAction.ts'
import { useSession } from '../auth/SessionContext.tsx'
import Button from '../components/Button.tsx'
import ErrorText from '../components/ErrorText.tsx'
import ScreenBar from '../components/ScreenBar.tsx'
import TextField from '../components/TextField.tsx'
import useTheme from '../theme/useTheme.ts'

/**
 * Deleting their account takes a code sent to their email, so nobody else holding their phone can, and happens 30 days
 * later, so signing in again before then keeps it. They're signed out everywhere at once.
 */
const DeleteAccountScreen = () => {
  const theme = useTheme()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const { me, request, signOut: forgetSession } = useSession()
  const [code, setCode] = useState('')
  const [isCodeSent, setCodeSent] = useState(false)
  const { run, busy, waiting, error } = useAction()

  const handleSendCode = () =>
    run(async () => {
      await request('/me/deletion/code', { method: 'POST' })
      setCodeSent(true)
    })

  const handleDelete = () =>
    run(async () => {
      await request('/me/deletion', { method: 'POST', body: { code: code.trim() } })
      // Every session ended on the server, so nothing left to upload can go: no need to ask
      await forgetSession()
    })

  return (
    // Android draws edge to edge, where the window no longer shrinks for the keyboard and the scroll view's keyboard insets are iOS only
    <KeyboardAvoidingView
      style={[styles.screen, { backgroundColor: theme.background }]}
      behavior='padding'
      enabled={Platform.OS === 'android'}
    >
      <ScreenBar testID='delete-account-back' title='Delete your account' onBack={router.back} />
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps='handled'
      >
        <Text style={{ color: theme.text }}>
          You’re signed out everywhere, and in {ACCOUNT_DELETION_DELAY_DAYS} days you leave every workspace and your
          account is deleted. Your messages stay in your rooms, shown as from “Deleted user”.
        </Text>
        <Text style={{ color: theme.text }}>Until then, sign in again to keep it.</Text>
        {isCodeSent ? (
          <>
            <TextField
              testID='delete-account-code'
              label={`The code sent to ${me?.user.email ?? 'your email'}`}
              value={code}
              keyboardType='number-pad'
              autoComplete='one-time-code'
              autoFocus
              onChangeText={setCode}
            />
            <ErrorText message={error} />
            <Button
              testID='delete-account-confirm'
              label='Delete my account'
              busy={busy}
              disabled={!code.trim() || waiting}
              onPress={() => void handleDelete()}
            />
          </>
        ) : (
          <>
            <ErrorText message={error} />
            <Button
              testID='delete-account-send-code'
              label='Email me a code'
              busy={busy}
              disabled={waiting}
              onPress={() => void handleSendCode()}
            />
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  )
}

export default DeleteAccountScreen

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: 16, gap: 12 },
})
