import TasksList from '../../../tasks/TasksList.tsx'
import TabScreen from '../../../shell/TabScreen.tsx'

const TasksTab = () => (
  <TabScreen searchFirst='tasks'>
    <TasksList />
  </TabScreen>
)

export default TasksTab
