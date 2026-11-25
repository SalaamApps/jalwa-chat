import TabScreen, { EmptyTab } from '../../../shell/TabScreen.tsx'

const RemindersTab = () => (
  <TabScreen>
    {() => <EmptyTab icon='alarm-outline' text='Messages you asked to be reminded about will show here.' />}
  </TabScreen>
)

export default RemindersTab
