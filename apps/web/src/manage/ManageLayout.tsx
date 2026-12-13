import { Outlet } from '@tanstack/react-router'

import { useNavigation } from '../screens/NavigationContext.tsx'
import { ConfirmProvider } from './ConfirmContext.tsx'

// The manage pages, which ask before serious changes through one dialog, and start afresh in another workspace
const ManageLayout = () => {
  const { workspace } = useNavigation()

  return (
    <ConfirmProvider>
      <Outlet key={workspace.id} />
    </ConfirmProvider>
  )
}

export default ManageLayout
