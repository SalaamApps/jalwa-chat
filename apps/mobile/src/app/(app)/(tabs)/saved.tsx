import SavedList from '../../../saved/SavedList.tsx'
import TabScreen from '../../../shell/TabScreen.tsx'

const SavedTab = () => (
  <TabScreen searchLabel='Search saved messages'>{(search) => <SavedList search={search} />}</TabScreen>
)

export default SavedTab
