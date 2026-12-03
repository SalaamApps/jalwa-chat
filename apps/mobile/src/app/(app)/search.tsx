import { useLocalSearchParams, useRouter } from 'expo-router'
import { View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import SearchScreen from '../../search/SearchScreen.tsx'
import { type AskedSearch, useOpenRoom } from '../../shell/SplitView.tsx'
import useTheme from '../../theme/useTheme.ts'
import { useWorkspace } from '../../workspace/WorkspaceContext.tsx'

// The search as its own screen, on a phone; on a wide screen it opens over the list instead (SplitView)
const SearchRoute = () => {
  const router = useRouter()
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const openRoom = useOpenRoom()
  const { workspace } = useWorkspace()
  const asked = useLocalSearchParams<AskedSearch>()

  return (
    <View
      style={{
        flex: 1,
        paddingTop: insets.top,
        paddingLeft: insets.left,
        paddingRight: insets.right,
        backgroundColor: theme.background,
      }}
    >
      <SearchScreen
        // What one workspace's search found isn't the next one's
        key={workspace.id}
        asked={asked}
        onClose={() => {
          router.back()
        }}
        onOpenRoom={openRoom}
      />
    </View>
  )
}

export default SearchRoute
