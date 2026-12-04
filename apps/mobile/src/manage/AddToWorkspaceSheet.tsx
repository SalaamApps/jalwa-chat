import { StyleSheet, Text, View } from 'react-native'

import Sheet from '../components/Sheet.tsx'
import SheetAction from '../components/SheetAction.tsx'
import useTheme from '../theme/useTheme.ts'
import type { Workspace } from '../workspace/WorkspaceContext.tsx'

type Props = {
  name: string
  // Whoever looks after the account, who has to be in every room it is in
  mainName: string | null
  // Where it can be added
  workspaces: Workspace[]
  visible: boolean
  onPick: (workspace: Workspace) => void
  onClose: () => void
}

// Picks another workspace the admin runs to put a managed account in, with the same sign-in
const AddToWorkspaceSheet = ({ name, mainName, workspaces, visible, onPick, onClose }: Props) => {
  const theme = useTheme()

  return (
    <Sheet visible={visible} onClose={onClose}>
      <View style={styles.content}>
        <Text style={[styles.title, { color: theme.text }]}>Add {name} to</Text>
        <Text style={{ color: theme.textMuted }}>
          They keep their username and password, and join the workspace’s rooms for everyone.
          {mainName && ` ${mainName} looks after them, and is added too unless already there.`}
        </Text>
        {workspaces.map((workspace) => (
          <SheetAction
            key={workspace.id}
            testID={`add-to-${workspace.name}`}
            icon='business-outline'
            label={workspace.name}
            onPress={() => {
              onPick(workspace)
            }}
          />
        ))}
      </View>
    </Sheet>
  )
}

export default AddToWorkspaceSheet

const styles = StyleSheet.create({
  content: { gap: 8, paddingBottom: 8 },
  title: { fontSize: 20, fontWeight: '700' },
})
