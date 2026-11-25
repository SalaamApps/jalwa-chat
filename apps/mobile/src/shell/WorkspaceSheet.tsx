import useWorkspaceUnread from '@jalwa/hooks/useWorkspaceUnread'
import { Fragment } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'

import { useSession } from '../auth/SessionContext.tsx'
import Avatar from '../components/Avatar.tsx'
import Icon from '../components/Icon.tsx'
import Sheet from '../components/Sheet.tsx'
import useTheme from '../theme/useTheme.ts'
import { useWorkspace } from '../workspace/WorkspaceContext.tsx'

type Props = {
  visible: boolean
  onClose: () => void
}

// Every workspace the person is in, by organisation, with what waits unread in each so nothing goes unseen elsewhere
const WorkspaceSheet = ({ visible, onClose }: Props) => {
  const theme = useTheme()
  const { session } = useSession()
  const { workspace: current, workspaces, setWorkspaceId } = useWorkspace()
  const unread = useWorkspaceUnread(session?.userId ?? '')

  return (
    <Sheet visible={visible} onClose={onClose}>
      {workspaces.map((workspace, index) => {
        const { unreadRooms = 0, mentioned = false } = unread.get(workspace.id) ?? {}
        const startsOrganisation = workspaces[index - 1]?.organisationId !== workspace.organisationId
        const summary = unreadRooms === 1 ? '1 unread room' : `${unreadRooms} unread rooms`

        return (
          <Fragment key={workspace.id}>
            {startsOrganisation && (
              <Text style={[styles.organisation, { color: theme.textMuted }]}>{workspace.organisationName}</Text>
            )}
            <Pressable
              testID={`workspace-${workspace.name}`}
              accessibilityRole='button'
              accessibilityState={{ selected: workspace.id === current.id }}
              style={({ pressed }) => [styles.row, pressed && { backgroundColor: theme.pressed }]}
              onPress={() => {
                setWorkspaceId(workspace.id)
                onClose()
              }}
            >
              <Avatar name={workspace.name} shape='rounded' size={40} />
              <View style={styles.text}>
                <Text style={[styles.name, { color: theme.text }]}>{workspace.name}</Text>
                <Text style={{ color: theme.textMuted }}>
                  {unreadRooms > 0 ? summary : 'All caught up'}
                  {mentioned ? ' · mentions you' : ''}
                </Text>
              </View>
              {workspace.id === current.id && <Icon name='checkmark-circle' size={24} color={theme.accent} />}
            </Pressable>
          </Fragment>
        )
      })}
    </Sheet>
  )
}

export default WorkspaceSheet

const styles = StyleSheet.create({
  organisation: {
    fontSize: 13,
    fontWeight: '600',
    textTransform: 'uppercase',
    paddingHorizontal: 8,
    paddingTop: 8,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 8, borderRadius: 12 },
  text: { flex: 1 },
  name: { fontSize: 16, fontWeight: '600' },
})
