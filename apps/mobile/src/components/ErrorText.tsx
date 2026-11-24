import { StyleSheet, Text } from 'react-native'

import useTheme from '../theme/useTheme.ts'

// The sentence to show under a form when something went wrong, read out as soon as it appears
const ErrorText = ({ testID = 'form-error', message }: { testID?: string; message: string | null }) => {
  const theme = useTheme()
  if (!message) return null

  return (
    <Text testID={testID} accessibilityRole='alert' style={[styles.error, { color: theme.danger }]}>
      {message}
    </Text>
  )
}

export default ErrorText

const styles = StyleSheet.create({
  error: { fontSize: 15, lineHeight: 20 },
})
