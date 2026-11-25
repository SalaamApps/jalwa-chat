import TabScreen, { EmptyTab } from '../../../shell/TabScreen.tsx'

const SavedTab = () => (
  <TabScreen searchLabel='Search saved messages'>
    {() => <EmptyTab icon='bookmark-outline' text='Messages you save will show here.' />}
  </TabScreen>
)

export default SavedTab
