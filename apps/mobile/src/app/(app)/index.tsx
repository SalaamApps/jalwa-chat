import { StyleSheet, Text, View } from 'react-native'

import { useSession } from '../auth/SessionContext.tsx'
import Button from '../components/Button.tsx'
import useTheme from '../theme/useTheme.ts'

// Where a signed-in person lands until the room list is built
const HomeScreen = () => {
  const theme = useTheme()
  const { me, signOut } = useSession()
  const name = me?.user.preferred_name ?? me?.user.name ?? me?.user.email

  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <Text testID='home-signed-in-as' style={[styles.title, { color: theme.text }]}>
        {name ? `Signed in as ${name}` : 'Signed in'}
      </Text>
      <Button testID='home-sign-out' label='Sign out' variant='plain' onPress={() => void signOut()} />
    </View>
  )
}

export default HomeScreen

const styles = StyleSheet.create({
  screen: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 },
  title: { fontSize: 22, fontWeight: '600', textAlign: 'center' },
})
