import { MessagesSquare } from 'lucide-react'

import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '../components/ui/empty.tsx'
import { useNavigation } from '../screens/NavigationContext.tsx'

// The page beside the sidebar before a room is open
const WorkspaceHome = () => {
  const { workspace } = useNavigation()

  return (
    <Empty className='flex-1'>
      <EmptyHeader>
        <EmptyMedia variant='icon'>
          <MessagesSquare />
        </EmptyMedia>
        <EmptyTitle>{workspace.name}</EmptyTitle>
        <EmptyDescription>Pick a room on the left to read and write in it.</EmptyDescription>
      </EmptyHeader>
    </Empty>
  )
}

export default WorkspaceHome
