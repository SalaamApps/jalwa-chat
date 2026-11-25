import { useEffect, useRef, useState } from 'react'
import { Modal, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import PasscodePad from './PasscodePad.tsx'
import usePasscodeCheck from './usePasscodeCheck.ts'
import Button from '../components/Button.tsx'
import useTheme from '../theme/useTheme.ts'

export type PasscodeStep =
  // Asks for the lock before changing it
  | { kind: 'check'; onPassed: () => void }
  // A new passcode, typed twice
  | { kind: 'choose'; onChosen: (passcode: string) => void }

type Props = {
  userId: string
  step: PasscodeStep | null
  onCancel: () => void
}

const Check = ({ userId, onPassed }: { userId: string; onPassed: () => void }) => {
  const { biometrics, tryBiometrics, submit, message, isWaiting } = usePasscodeCheck(
    userId,
    'Change the account’s lock',
    onPassed,
  )
  const hasAsked = useRef(false)

  useEffect(() => {
    if (!biometrics || hasAsked.current) return
    hasAsked.current = true
    void tryBiometrics()
  }, [biometrics, tryBiometrics])

  return (
    <PasscodePad
      title='Type your passcode'
      message={message}
      isError={message !== null}
      disabled={isWaiting}
      biometrics={biometrics}
      onBiometrics={() => void tryBiometrics()}
      onComplete={(passcode) => void submit(passcode)}
    />
  )
}

const Choose = ({ onChosen }: { onChosen: (passcode: string) => void }) => {
  const [first, setFirst] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  return (
    <PasscodePad
      // A new pad for each step, so the dots start empty
      key={first ?? 'first'}
      title={first ? 'Type it again' : 'Choose a 6-digit passcode'}
      message={message}
      isError={message !== null}
      onComplete={(passcode) => {
        if (!first) {
          setFirst(passcode)
          setMessage(null)
        } else if (passcode === first) {
          onChosen(passcode)
        } else {
          setFirst(null)
          setMessage('Those didn’t match. Choose one again.')
        }
      }}
    />
  )
}

/** The passcode pad over settings: asking for the lock before it changes, or choosing a new passcode. */
const PasscodeModal = ({ userId, step, onCancel }: Props) => {
  const theme = useTheme()
  const insets = useSafeAreaInsets()

  return (
    <Modal visible={step !== null} animationType='slide' presentationStyle='fullScreen' onRequestClose={onCancel}>
      <View
        style={[
          styles.screen,
          { backgroundColor: theme.background, paddingTop: insets.top + 48, paddingBottom: insets.bottom + 16 },
        ]}
      >
        {step?.kind === 'check' && <Check userId={userId} onPassed={step.onPassed} />}
        {step?.kind === 'choose' && <Choose onChosen={step.onChosen} />}
        <Button testID='passcode-cancel' label='Cancel' variant='plain' onPress={onCancel} />
      </View>
    </Modal>
  )
}

export default PasscodeModal

const styles = StyleSheet.create({
  screen: { flex: 1, alignItems: 'center', gap: 24, paddingHorizontal: 16 },
})
