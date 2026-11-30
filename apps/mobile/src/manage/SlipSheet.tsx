import { Share, StyleSheet, Text, View } from 'react-native'

import Button from '../components/Button.tsx'
import Sheet from '../components/Sheet.tsx'
import useTheme from '../theme/useTheme.ts'

export type Slip = { organisation: string; username: string; password: string }

export const slipTextOf = (name: string, slip: Slip) =>
  [
    `Jalwa sign-in for ${name}`,
    `Organisation: ${slip.organisation}`,
    `Username: ${slip.username}`,
    `Password: ${slip.password}`,
    'In the Jalwa app, tap “Sign in with a username and password” and type these in.',
  ].join('\n')

type Props = {
  // Whose it is; null while no slip is open
  name: string
  slip: Slip | null
  onClose: () => void
}

/**
 * A managed account's sign-in, shown once, as the backend keeps only a hash of the password. Share hands it to the
 * phone's share sheet, to print, AirDrop or message to the person who looks after them.
 */
// shortcut: the slip's QR comes with universal links, after the first build; until then it is text
const SlipSheet = ({ name, slip, onClose }: Props) => {
  const theme = useTheme()

  return (
    <Sheet visible={slip !== null} onClose={onClose}>
      {slip && (
        <View style={styles.slip}>
          <Text style={[styles.title, { color: theme.text }]}>Sign-in slip for {name}</Text>
          <Text style={{ color: theme.textMuted }}>Share or print it now. It’s shown only once.</Text>
          <View style={[styles.card, { backgroundColor: theme.surface }]}>
            <Text style={{ color: theme.textMuted }}>Organisation</Text>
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
          <Button
            testID='slip-share'
            label='Share or print'
            onPress={() => {
              Share.share({ message: slipTextOf(name, slip) }).catch((error: unknown) => {
                console.warn('[MANAGE] Could not share the slip', error)
              })
            }}
          />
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
  value: { fontSize: 20, fontWeight: '600', fontVariant: ['tabular-nums'], marginBottom: 8 },
})
