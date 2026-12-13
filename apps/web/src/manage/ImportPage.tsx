import ImportTab from '../screens/admin/ImportTab.tsx'
import ManagePage from './ManagePage.tsx'

const ImportPage = () => (
  <ManagePage title='Import and export' description='Bring people in from a file, or take everyone out to one.'>
    <ImportTab />
  </ManagePage>
)

export default ImportPage
