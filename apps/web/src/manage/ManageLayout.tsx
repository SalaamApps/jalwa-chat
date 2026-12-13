import { Outlet } from '@tanstack/react-router'

import { useNavigation } from '../screens/NavigationContext.tsx'

// The manage pages, which start afresh in another workspace
const ManageLayout = () => {
  const { workspace } = useNavigation()

  return <Outlet key={workspace.id} />
}

export default ManageLayout
