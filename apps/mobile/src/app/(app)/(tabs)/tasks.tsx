import TabScreen from '../../../shell/TabScreen.tsx'
import TasksList from '../../../tasks/TasksList.tsx'

const TasksTab = () => <TabScreen searchLabel='Search tasks'>{(search) => <TasksList search={search} />}</TabScreen>

export default TasksTab
