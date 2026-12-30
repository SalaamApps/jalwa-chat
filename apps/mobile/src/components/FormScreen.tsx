import type { ReactNode } from 'react'
import { Image, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import markImage from '../../assets/images/mark.png'
import useTheme from '../theme/useTheme.ts'

type Props = {
  titleTestID?: string
  title: string
  lede: string
  children: ReactNode
}

// A screen of one short form with the logo above it, as when signing in or starting out. Scrolls above the keyboard
// by its insets, which iOS sets back when the keyboard goes, where a padded KeyboardAvoidingView could stay shrunk
const FormScreen = ({ titleTestID, title, lede, children }: Props) => {
  const theme = useTheme()
  const insets = useSafeAreaInsets()

  return (
    // Android draws edge to edge, where the window no longer shrinks for the keyboard and the scroll view's keyboard insets are iOS only
    <KeyboardAvoidingView
      style={[styles.screen, { backgroundColor: theme.background }]}
      behavior='padding'
      enabled={Platform.OS === 'android'}
    >
      <ScrollView
        contentContainerStyle={[styles.content, { paddingTop: insets.top + 48, paddingBottom: insets.bottom + 24 }]}
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps='handled'
      >
        <View style={styles.header}>
          <Image
            source={markImage}
            style={[styles.mark, { tintColor: theme.brand }]}
            accessibilityIgnoresInvertColors
          />
          <Text testID={titleTestID} accessibilityRole='header' style={[styles.title, { color: theme.text }]}>
            {title}
          </Text>
          <Text style={[styles.lede, { color: theme.textMuted }]}>{lede}</Text>
        </View>
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  )
}

export default FormScreen

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { flexGrow: 1, width: '100%', maxWidth: 440, alignSelf: 'center', paddingHorizontal: 24, gap: 24 },
  header: { gap: 10 },
  mark: { width: 44, height: 48, marginBottom: 12 },
  title: { fontSize: 30, fontWeight: '700' },
  lede: { fontSize: 17, lineHeight: 23 },
})
