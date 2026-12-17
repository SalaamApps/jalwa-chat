import { StyleSheet, View } from 'react-native'

import useAction from '../api/useAction.ts'
import { useSession } from '../auth/SessionContext.tsx'
import Button from '../components/Button.tsx'
import ErrorText from '../components/ErrorText.tsx'
import FormScreen from '../components/FormScreen.tsx'

/**
 * Before anything else, someone who asked to delete their account and signed in again within the 30 days chooses to
 * keep it, or signs out and lets it go on the day.
 */
const KeepAccountScreen = ({ deletionDueAt }: { deletionDueAt: string }) => {
  // Outside the database, and nothing waits to upload: the backend refuses syncing until the step is taken
  const { request, reloadMe, signOut } = useSession()
  const { run, busy, error } = useAction()
  const day = new Date(deletionDueAt).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })

  const handleKeep = () =>
    run(async () => {
      await request('/me/deletion', { method: 'DELETE' })
      await reloadMe()
    })

  return (
    <FormScreen
      titleTestID='keep-account-title'
      title='Your account will be deleted'
      lede={`You asked to delete your account, so it goes on ${day}. Keep it to carry on using Jalwa as before.`}
    >
      <View style={styles.form}>
        <ErrorText message={error} />
        <Button testID='keep-account' label='Keep my account' busy={busy} onPress={() => void handleKeep()} />
        <Button
          testID='keep-account-sign-out'
          label='Sign out and let it be deleted'
          variant='plain'
          onPress={() => void signOut()}
        />
      </View>
    </FormScreen>
  )
}

export default KeepAccountScreen

const styles = StyleSheet.create({
  form: { gap: 16 },
})
