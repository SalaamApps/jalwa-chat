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

type Props = { member: WorkspaceMember; visible: boolean; onClose: () => void }

// Someone's name, the name they go by and their title, which admins set to the organisation's naming conventions
const RenameSheet = ({ member, visible, onClose }: Props) => {
  const theme = useTheme()
  const { request } = useSession()
  const { workspace } = useWorkspace()
  const [name, setName] = useState(member.name ?? '')
  const [preferredName, setPreferredName] = useState(member.preferred_name ?? '')
  const [title, setTitle] = useState(member.title ?? '')
  const { run, busy, error } = useAction()

  const handleSave = () =>
    run(async () => {
      await request(`/organisations/${workspace.organisationId}/members/${member.id}/profile`, {
        method: 'PUT',
        body: { name: name.trim(), preferredName: preferredName.trim() || null, title: title.trim() || null },
      })
      onClose()
    })

  return (
    <Sheet visible={visible} onClose={onClose}>
      <View style={styles.form}>
        <Text style={[styles.title, { color: theme.text }]}>Name and title</Text>
        <TextField testID='person-name-field' label='Full name' value={name} onChangeText={setName} />
        <TextField
          testID='person-preferred-name-field'
          label='Name they go by'
          hint='Shown in place of their name, such as Auntie Umm Yusuf.'
          value={preferredName}
          onChangeText={setPreferredName}
        />
        <TextField testID='person-title-field' label='Title' value={title} onChangeText={setTitle} />
        <ErrorText message={error} />
        <Button
          testID='person-name-save'
          label='Save'
          busy={busy}
          disabled={!name.trim()}
          onPress={() => void handleSave()}
        />
      </View>
    </Sheet>
  )
}

export default RenameSheet

const styles = StyleSheet.create({
  form: { gap: 12, paddingBottom: 16 },
  title: { fontSize: 20, fontWeight: '700' },
})
