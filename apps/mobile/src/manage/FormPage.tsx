import { useRouter } from 'expo-router'
import type { ReactNode } from 'react'
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import ScreenBar from '../components/ScreenBar.tsx'
import useTheme from '../theme/useTheme.ts'

type Props = { testID: string; title: string; lede: string; children: ReactNode }

/** An admin's form pushed over the tabs: back and its title, a sentence on what it does, then its fields. */
const FormPage = ({ testID, title, lede, children }: Props) => {
  const theme = useTheme()
  const router = useRouter()
  const insets = useSafeAreaInsets()

  return (
    // Android draws edge to edge, where the window no longer shrinks for the keyboard and the scroll view's keyboard insets are iOS only
    <KeyboardAvoidingView
      style={[styles.screen, { backgroundColor: theme.background }]}
      behavior='padding'
      enabled={Platform.OS === 'android'}
    >
      <ScreenBar testID={`${testID}-back`} title={title} onBack={router.back} />
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps='handled'
        // A box of several lines keeps the keyboard up on Return, so dragging the page is how it goes
        keyboardDismissMode='interactive'
      >
        <Text style={{ color: theme.textMuted, fontSize: 15 }}>{lede}</Text>
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  )
}

export default FormPage

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: 16, gap: 18 },
})
