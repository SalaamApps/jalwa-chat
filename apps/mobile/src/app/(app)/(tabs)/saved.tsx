import TabScreen, { EmptyTab } from '../../../shell/TabScreen.tsx'

const SavedTab = () => (
  <TabScreen>{() => <EmptyTab icon='bookmark-outline' text='Messages you save will show here.' />}</TabScreen>
)

export default SavedTab
