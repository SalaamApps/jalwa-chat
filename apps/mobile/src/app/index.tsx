import { StyleSheet, Text, View } from 'react-native'

import useTheme from '../theme/useTheme.ts'

const WelcomeScreen = () => {
  const theme = useTheme()

  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <Text testID='welcome-title' style={[styles.title, { color: theme.text }]}>
        Jalwa
      </Text>
      <Text style={[styles.lede, { color: theme.textMuted }]}>Messages for your school, in one place.</Text>
    </View>
  )
}

export default WelcomeScreen

const styles = StyleSheet.create({
  screen: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 8 },
  title: { fontSize: 34, fontWeight: '700' },
  lede: { fontSize: 17, textAlign: 'center' },
})
