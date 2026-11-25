import { useEffect, useRef, useState } from 'react'
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { useAppLock } from './AppLockContext.tsx'
import PasscodePad from './PasscodePad.tsx'
import usePasscodeCheck from './usePasscodeCheck.ts'
import { useSession } from '../auth/SessionContext.tsx'
import useAccountSummaries from '../auth/useAccountSummaries.ts'
import Avatar from '../components/Avatar.tsx'
import Button from '../components/Button.tsx'
import useTheme from '../theme/useTheme.ts'

/**
 * Over the whole app while the open account is locked: Face ID or a fingerprint straight away, the passcode pad, a
 * way to another account on the phone, so a child is never stuck, and Forgot passcode, which signs the account out.
 */
const LockView = ({ userId }: { userId: string }) => {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const { switchAccount, signOut } = useSession()
  const { unlock } = useAppLock()
  const accounts = useAccountSummaries()
  const [isChoosingAccount, setIsChoosingAccount] = useState(false)
  const account = accounts.find((each) => each.userId === userId)
  const others = accounts.filter((each) => each.userId !== userId)
  const name = account?.name ?? ''
  const { biometrics, tryBiometrics, submit, message, isWaiting } = usePasscodeCheck(
    userId,
    `Unlock ${name}’s account`,
    unlock,
  )

  const hasAsked = useRef(false)

  // Face ID or a fingerprint first, once, when the phone says it has one
  useEffect(() => {
    if (!biometrics || hasAsked.current) return
    hasAsked.current = true
    void tryBiometrics()
  }, [biometrics, tryBiometrics])

  const handleForgot = () => {
    Alert.alert(
      'Sign out of this account?',
      `To set a new passcode, sign out and sign in again as ${name}. Messages stay on the server, but changes not yet sent from this phone are lost.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Sign out', style: 'destructive', onPress: () => void signOut() },
      ],
    )
  }

  return (
    <View testID='lock-view' style={[styles.screen, { backgroundColor: theme.background }]}>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingTop: insets.top + 32, paddingBottom: insets.bottom + 16 }]}
      >
        <View style={styles.who}>
          <Avatar name={name} size={56} />
          <Text testID='lock-name' style={[styles.name, { color: theme.text }]}>
            {name}
          </Text>
        </View>
        {isChoosingAccount ? (
          <View style={styles.accounts}>
            {others.map((other) => (
              <Pressable
                key={other.userId}
                testID={`lock-account-${other.userId}`}
                accessibilityRole='button'
                accessibilityLabel={`${other.name}, ${other.signsInWith}`}
                style={({ pressed }) => [styles.account, pressed && { backgroundColor: theme.pressed }]}
                onPress={() => {
                  switchAccount(other.userId)
                }}
              >
                <Avatar name={other.name} size={40} />
                <View style={styles.accountText}>
                  <Text style={{ color: theme.text, fontSize: 16 }}>{other.name}</Text>
                  <Text style={{ color: theme.textMuted }}>{other.signsInWith}</Text>
                </View>
              </Pressable>
            ))}
            <Button
              label='Back to the passcode'
              variant='plain'
              onPress={() => {
                setIsChoosingAccount(false)
              }}
            />
          </View>
        ) : (
          <>
            <PasscodePad
              title='Type the passcode'
              message={message}
              isError={message !== null}
              disabled={isWaiting}
              biometrics={biometrics}
              onBiometrics={() => void tryBiometrics()}
              onComplete={(passcode) => void submit(passcode)}
            />
            <View style={styles.links}>
              {others.length > 0 && (
                <Button
                  testID='lock-other-account'
                  label='Use another account'
                  variant='plain'
                  onPress={() => {
                    setIsChoosingAccount(true)
                  }}
                />
              )}
              <Button testID='lock-forgot' label='Forgot passcode?' variant='plain' onPress={handleForgot} />
            </View>
          </>
        )}
      </ScrollView>
    </View>
  )
}

export default LockView

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { flexGrow: 1, alignItems: 'center', gap: 24, paddingHorizontal: 16 },
  who: { alignItems: 'center', gap: 8 },
  name: { fontSize: 18, fontWeight: '600' },
  accounts: { alignSelf: 'stretch', gap: 4, maxWidth: 480, width: '100%' },
  account: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 12 },
  accountText: { flex: 1, gap: 2 },
  links: { alignItems: 'center' },
})
