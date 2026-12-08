import * as SecureStore from 'expo-secure-store'
import { useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'

import Button from '../components/Button.tsx'
import FormScreen from '../components/FormScreen.tsx'
import safetyKeyOf from './safetyReminder.ts'
import useTheme from '../theme/useTheme.ts'

type Props = {
  userId: string
  onDone: () => void
}

const TIPS = [
  'Keep your password and sign-in slip to yourself.',
  'Think before you share a photo, your address or your phone number. Once sent, others can save it.',
  'Be kind. Your group’s admins can read every room.',
  'If a message worries you, press and hold it, then tap Report to admins.',
  'Never meet someone you only know from messages without an adult you trust.',
  'If anything worries or upsets you, tell a parent, a teacher or another adult you trust.',
]

// Shown once on each phone to a managed account, such as a child's, before it can send anything
const SafetyScreen = ({ userId, onDone }: Props) => {
  const theme = useTheme()
  const [saving, setSaving] = useState(false)

  const handleContinue = async () => {
    setSaving(true)
    try {
      await SecureStore.setItemAsync(safetyKeyOf(userId), 'true')
    } catch (error) {
      // Showing it again next time does no harm
      console.warn('[START] Could not remember the safety reminder', error)
    } finally {
      setSaving(false)
    }
    onDone()
  }

  return (
    <FormScreen titleTestID='safety-title' title='Staying safe' lede='Jalwa is for talking with your group.'>
      <View style={styles.tips}>
        {TIPS.map((tip) => (
          <Text key={tip} style={[styles.tip, { color: theme.text }]}>
            {tip}
          </Text>
        ))}
      </View>
      <Button testID='safety-continue' label='I understand' busy={saving} onPress={() => void handleContinue()} />
    </FormScreen>
  )
}

export default SafetyScreen

const styles = StyleSheet.create({
  tips: { gap: 12 },
  tip: { fontSize: 16, lineHeight: 22 },
})
