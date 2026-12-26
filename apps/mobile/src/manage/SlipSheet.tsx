import { type SignInSlip, slipLinkOf } from '@jalwa/shared/signInSlips'
import { useState } from 'react'
import { Alert, Share, StyleSheet, Text, View } from 'react-native'

import Button from '../components/Button.tsx'
import QrCode from '../components/QrCode.tsx'
import Sheet, { afterSheetCloses } from '../components/Sheet.tsx'
import { LINK_URL } from '../links.ts'
import useTheme from '../theme/useTheme.ts'

export type Slip = SignInSlip

export const slipTextOf = (name: string, slip: Slip) =>
  [
    `Jalwa sign-in for ${name}`,
    `Organisation handle: ${slip.organisation}`,
    `Username: ${slip.username}`,
    `Password: ${slip.password}`,
    'In the Jalwa app, tap “Sign in with a username and password” and type these in, or open this link on the phone:',
    slipLinkOf(slip, LINK_URL),
  ].join('\n')

type Props = {
  // Whose it is; null while no slip is open
  name: string
  slip: Slip | null
  onClose: () => void
}

/**
 * A managed account's sign-in, shown once, as the backend keeps only a hash of the password. Share hands it to the
 * phone's share sheet, to print, AirDrop or message to the person who looks after them. Swiped away, or closed with
 * Android's back, it asks first, with Show it again, as the password can't be got back.
 */
// shortcut: the slip's QR comes with universal links, after the first build; until then it is text
const SlipSheet = ({ name, slip, onClose }: Props) => {
  const theme = useTheme()
  // The slip swiped away, while asking whether to close it for good
  const [hiddenSlip, setHiddenSlip] = useState<Slip | null>(null)

  const handleShare = async () => {
    if (!slip) return
    try {
      await Share.share({ message: slipTextOf(name, slip) })
    } catch (error) {
      console.warn('[MANAGE] Could not share the slip', error)
    }
  }

  const handleSwipedAway = () => {
    setHiddenSlip(slip)
    Alert.alert(
      'Close the sign-in slip?',
      'It’s shown only once. Without it, you’d reset their password for a new one.',
      [
        {
          text: 'Show it again',
          style: 'cancel',
          onPress: () => {
            afterSheetCloses(() => {
              setHiddenSlip(null)
            })
          },
        },
        { text: 'Close', style: 'destructive', onPress: onClose },
      ],
    )
  }

  return (
    <Sheet visible={slip !== null && slip !== hiddenSlip} onClose={handleSwipedAway}>
      {slip && (
        <View style={styles.slip}>
          <Text style={[styles.title, { color: theme.text }]}>Sign-in slip for {name}</Text>
          <Text style={{ color: theme.textMuted }}>Share or print it now. It’s shown only once.</Text>
          <View style={[styles.card, { backgroundColor: theme.surface }]}>
            <Text style={{ color: theme.textMuted }}>Organisation handle</Text>
            <Text testID='slip-organisation' style={[styles.value, { color: theme.text }]} selectable>
              {slip.organisation}
            </Text>
            <Text style={{ color: theme.textMuted }}>Username</Text>
            <Text testID='slip-username' style={[styles.value, { color: theme.text }]} selectable>
              {slip.username}
            </Text>
            <Text style={{ color: theme.textMuted }}>Password</Text>
            <Text testID='slip-password' style={[styles.value, { color: theme.text }]} selectable>
              {slip.password}
            </Text>
          </View>
          <QrCode
            value={slipLinkOf(slip, LINK_URL)}
            size={184}
            accessibilityLabel={`QR code for ${name}’s sign-in, to scan on the phone they’ll use`}
          />
          <Text style={[styles.qrHint, { color: theme.textMuted }]}>
            Scan it with the phone {name} will use, to sign in without typing.
          </Text>
          <Button testID='slip-share' label='Share or print' onPress={() => void handleShare()} />
          <Button testID='slip-done' label='Done' variant='plain' onPress={onClose} />
        </View>
      )}
    </Sheet>
  )
}

export default SlipSheet

const styles = StyleSheet.create({
  slip: { gap: 12, paddingBottom: 16 },
  title: { fontSize: 20, fontWeight: '700' },
  card: { borderRadius: 12, padding: 16, gap: 2 },
  qrHint: { textAlign: 'center' },
  value: { fontSize: 20, fontWeight: '600', fontVariant: ['tabular-nums'], marginBottom: 8 },
})
