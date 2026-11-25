import TabScreen, { EmptyTab } from '../../../shell/TabScreen.tsx'

const TasksTab = () => (
  <TabScreen>
    {() => <EmptyTab icon='checkbox-outline' text='Tasks asked of you, and those you sent, will show here.' />}
  </TabScreen>
)

export default TasksTab
