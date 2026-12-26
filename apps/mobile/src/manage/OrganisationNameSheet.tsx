import { useState } from 'react'
import { Alert, StyleSheet, Text, View } from 'react-native'

import useAction from '../api/useAction.ts'
import { useSession } from '../auth/SessionContext.tsx'
import Button from '../components/Button.tsx'
import ErrorText from '../components/ErrorText.tsx'
import Sheet from '../components/Sheet.tsx'
import TextField from '../components/TextField.tsx'
import useTheme from '../theme/useTheme.ts'

type Organisation = { name: string; handle: string; archiveRetentionDays: number }

type Props = {
  path: string
  organisation: Organisation
  visible: boolean
  onClose: () => void
  onSaved: (organisation: Organisation) => void
}

/**
 * The organisation's name, and the handle managed accounts type to sign in. A new handle stops every slip handed out
 * with the old one, so it asks first, as the web's Organisation page does.
 */
const OrganisationNameSheet = ({ path, organisation, visible, onClose, onSaved }: Props) => {
  const theme = useTheme()
  const { request, reloadMe } = useSession()
  const [name, setName] = useState(organisation.name)
  const [handle, setHandle] = useState(organisation.handle)
  const { run, busy, error } = useAction()

  const save = () =>
    run(async () => {
      const saved = await request<{ organisation: Organisation }>(path, {
        method: 'PATCH',
        body: { name: name.trim(), handle: handle.trim() },
      })
      // Names and handles come from /me, so it loads again to show the new ones
      await reloadMe()
      onSaved(saved.organisation)
      onClose()
    })

  const handleSave = () => {
    if (handle.trim() === organisation.handle) {
      void save()
      return
    }
    Alert.alert(
      `Change the handle to ${handle.trim()}?`,
      `Managed accounts type it to sign in, so every sign-in slip handed out with ${organisation.handle} stops working. Hand out new slips.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Change the handle', style: 'destructive', onPress: () => void save() },
      ],
    )
  }

  const isChanged = name.trim() !== organisation.name || handle.trim() !== organisation.handle

  return (
    <Sheet visible={visible} onClose={onClose}>
      <View style={styles.form}>
        <Text style={[styles.title, { color: theme.text }]}>Name and handle</Text>
        <TextField testID='organisation-name-field' label='Organisation name' value={name} onChangeText={setName} />
        <TextField
          testID='organisation-handle-field'
          label='Handle'
          hint='Managed accounts type it to sign in, with their username.'
          autoCapitalize='none'
          autoCorrect={false}
          value={handle}
          onChangeText={setHandle}
        />
        <ErrorText message={error} />
        <Button
          testID='organisation-name-save'
          label='Save'
          busy={busy}
          disabled={!name.trim() || !handle.trim() || !isChanged}
          onPress={handleSave}
        />
      </View>
    </Sheet>
  )
}

export default OrganisationNameSheet

const styles = StyleSheet.create({
  form: { gap: 12, paddingBottom: 16 },
  title: { fontSize: 20, fontWeight: '700' },
})
