import LabelsTab from '../screens/admin/LabelsTab.tsx'
import ManagePage from './ManagePage.tsx'

const LabelsPage = () => (
  <ManagePage title='Labels' description='People and room labels, and the groups they sit in.'>
    <LabelsTab />
  </ManagePage>
)

export default LabelsPage
