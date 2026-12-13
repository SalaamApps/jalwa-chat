import { Outlet } from '@tanstack/react-router'

import { useWorkspace } from '../shell/WorkspaceContext.tsx'

// The manage pages, which start afresh in another workspace
const ManageLayout = () => {
  const { workspace } = useWorkspace()

  return <Outlet key={workspace.id} />
}

export default ManageLayout
