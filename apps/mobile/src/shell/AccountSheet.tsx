import useUserProfile from '@jalwa/hooks/useUserProfile'
import { useRouter } from 'expo-router'
import { StyleSheet, Text, View } from 'react-native'

import AccountSwitcher from './AccountSwitcher.tsx'
import { useSession } from '../auth/SessionContext.tsx'
import Avatar from '../components/Avatar.tsx'
import Sheet, { afterSheetCloses } from '../components/Sheet.tsx'
import SheetAction from '../components/SheetAction.tsx'
import useSignOut from '../sync/useSignOut.ts'
import useTheme from '../theme/useTheme.ts'

type Props = {
  visible: boolean
  onClose: () => void
}

// Your avatar's sheet, as in Google's apps: who you are, your other accounts, and everything about your settings
const AccountSheet = ({ visible, onClose }: Props) => {
  const theme = useTheme()
  const { session } = useSession()
  const { profile } = useUserProfile(session?.userId ?? '')
  const signOut = useSignOut()
  const router = useRouter()
  const name = profile?.preferred_name ?? profile?.name ?? ''

  return (
    <Sheet visible={visible} onClose={onClose}>
      <View style={styles.header}>
        <Avatar name={name} size={64} />
        <Text testID='account-name' style={[styles.name, { color: theme.text }]}>
          {name}
        </Text>
        {profile?.email && <Text style={{ color: theme.textMuted }}>{profile.email}</Text>}
      </View>
      <AccountSwitcher
        onSwitched={onClose}
        onAdd={() => {
          onClose()
          afterSheetCloses(() => {
            router.push('/add-account')
          })
        }}
      />
      <SheetAction
        testID='account-scheduled'
        icon='time-outline'
        label='Scheduled messages'
        onPress={() => {
          onClose()
          afterSheetCloses(() => {
            router.push('/scheduled')
          })
        }}
      />
      <SheetAction
        testID='account-settings'
        icon='settings-outline'
        label='Settings'
        onPress={() => {
          onClose()
          afterSheetCloses(() => {
            router.push('/settings')
          })
        }}
      />
      <SheetAction
        testID='account-sign-out'
        icon='log-out-outline'
        label='Sign out'
        onPress={() => {
          onClose()
          // Signing out may ask first, and iOS shows nothing while the sheet is still going away
          afterSheetCloses(() => {
            void signOut()
          })
        }}
      />
    </Sheet>
  )
}

export default AccountSheet

const styles = StyleSheet.create({
  header: { alignItems: 'center', gap: 4, paddingVertical: 8 },
  name: { fontSize: 20, fontWeight: '700', marginTop: 4 },
})
