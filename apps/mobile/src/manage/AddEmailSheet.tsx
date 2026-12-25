import { useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'

import type { WorkspaceMember } from '@jalwa/client/workspaceMembers'
import useAction from '../api/useAction.ts'
import { useSession } from '../auth/SessionContext.tsx'
import Button from '../components/Button.tsx'
import ErrorText from '../components/ErrorText.tsx'
import Sheet from '../components/Sheet.tsx'
import TextField from '../components/TextField.tsx'
import useTheme from '../theme/useTheme.ts'
import { useWorkspace } from '../workspace/WorkspaceContext.tsx'

type Props = { member: WorkspaceMember; visible: boolean; onClose: () => void; onAdded: () => void }

// Turns a managed account into one that signs in with its own email address, for good
const AddEmailSheet = ({ member, visible, onClose, onAdded }: Props) => {
  const theme = useTheme()
  const { request } = useSession()
  const { workspace } = useWorkspace()
  const [email, setEmail] = useState('')
  const { run, busy, error } = useAction()

  const handleAdd = () =>
    run(async () => {
      await request(`/organisations/${workspace.organisationId}/members/${member.id}/email`, {
        method: 'PUT',
        body: { email: email.trim() },
      })
      onAdded()
    })

  return (
    <Sheet visible={visible} onClose={onClose}>
      <View style={styles.form}>
        <Text style={[styles.title, { color: theme.text }]}>Add an email address</Text>
        <TextField
          testID='person-email-field'
          label='Email address'
          hint='They sign in with this address from now on, and their username and password stop working. They’re signed out, and it can’t be undone, as the account becomes theirs.'
          value={email}
          onChangeText={setEmail}
          autoCapitalize='none'
          autoComplete='email'
          autoCorrect={false}
          keyboardType='email-address'
        />
        <ErrorText message={error} />
        <Button
          testID='person-email-save'
          label='Add email address'
          busy={busy}
          disabled={!email.trim()}
          onPress={() => void handleAdd()}
        />
      </View>
    </Sheet>
  )
}

export default AddEmailSheet

const styles = StyleSheet.create({
  form: { gap: 12, paddingBottom: 16 },
  title: { fontSize: 20, fontWeight: '700' },
})
