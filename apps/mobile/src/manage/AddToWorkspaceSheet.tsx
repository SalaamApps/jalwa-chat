import { StyleSheet, Text, View } from 'react-native'

import type { WorkspaceMember } from './workspaceMembers.ts'
import useAction from '../api/useAction.ts'
import { useSession } from '../auth/SessionContext.tsx'
import ErrorText from '../components/ErrorText.tsx'
import Sheet from '../components/Sheet.tsx'
import SheetAction from '../components/SheetAction.tsx'
import useTheme from '../theme/useTheme.ts'
import { useWorkspace, type Workspace } from '../workspace/WorkspaceContext.tsx'

type Props = {
  member: WorkspaceMember
  // Whoever looks after the account, who has to be in every room it is in
  mainName: string | null
  // Where it can be added
  workspaces: Workspace[]
  visible: boolean
  onAdded: (workspace: Workspace) => void
  onClose: () => void
}

// Puts a managed account in another workspace the admin runs, with the same sign-in
const AddToWorkspaceSheet = ({ member, mainName, workspaces, visible, onAdded, onClose }: Props) => {
  const theme = useTheme()
  const { request } = useSession()
  const { workspace: current } = useWorkspace()
  const { run, error } = useAction()

  const handleAdd = (workspace: Workspace) =>
    run(async () => {
      await request(`/workspaces/${workspace.id}/managed-accounts/${member.id}`, {
        method: 'PUT',
        body: { fromWorkspaceId: current.id },
      })
      onAdded(workspace)
    })

  return (
    <Sheet visible={visible} onClose={onClose}>
      <View style={styles.content}>
        <Text style={[styles.title, { color: theme.text }]}>Add {member.name} to</Text>
        <Text style={{ color: theme.textMuted }}>
          They keep their username and password, and join the workspace’s rooms for everyone.
          {mainName && ` ${mainName} looks after them, so is added too.`}
        </Text>
        {workspaces.map((workspace) => (
          <SheetAction
            key={workspace.id}
            testID={`add-to-${workspace.name}`}
            icon='business-outline'
            label={workspace.name}
            onPress={() => void handleAdd(workspace)}
          />
        ))}
        <ErrorText message={error} />
      </View>
    </Sheet>
  )
}

export default AddToWorkspaceSheet

const styles = StyleSheet.create({
  content: { gap: 8, paddingBottom: 8 },
  title: { fontSize: 20, fontWeight: '700' },
})
