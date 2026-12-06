import { StyleSheet, Text } from 'react-native'

import { useAppUpdate } from './AppUpdateContext.tsx'
import { useSession } from '../auth/SessionContext.tsx'
import Button from '../components/Button.tsx'
import Sheet from '../components/Sheet.tsx'
import { useAppLock } from '../lock/AppLockContext.tsx'
import useTheme from '../theme/useTheme.ts'

/**
 * Asks to restart now when an update fixes something that can't wait, or takes back an update that went wrong. It can
 * be put off, and comes back with the next one.
 */
const UrgentUpdateSheet = () => {
  const theme = useTheme()
  const { session } = useSession()
  const { locks } = useAppLock()
  const { status, isNoticeDismissed, restart, dismissNotice } = useAppUpdate()
  const isLocked = Boolean(locks.get(session?.userId ?? ''))

  return (
    <Sheet visible={status === 'urgent' && !isNoticeDismissed} onClose={dismissNotice}>
      <Text style={[styles.title, { color: theme.text }]}>An important update is ready</Text>
      <Text style={[styles.body, { color: theme.textMuted }]}>
        It fixes a problem in this version of Jalwa. Restarting takes a few seconds, and your drafts are kept.
        {isLocked ? ' You’ll unlock Jalwa again after.' : ''}
      </Text>
      <Button testID='urgent-update-restart' label='Restart now' onPress={() => void restart()} />
      <Button testID='urgent-update-later' label='Later' variant='plain' onPress={dismissNotice} />
    </Sheet>
  )
}

export default UrgentUpdateSheet

const styles = StyleSheet.create({
  title: { fontSize: 20, fontWeight: '700', marginTop: 4 },
  body: { fontSize: 15, lineHeight: 21, marginBottom: 8 },
})
