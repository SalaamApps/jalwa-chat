import ArchiveTab from '../screens/admin/ArchiveTab.tsx'
import ManagePage from './ManagePage.tsx'

const ArchivePage = () => (
  <ManagePage
    title='Archive'
    description='Every message sent in the workspace, kept for as long as the organisation chooses.'
  >
    <ArchiveTab />
  </ManagePage>
)

export default ArchivePage
