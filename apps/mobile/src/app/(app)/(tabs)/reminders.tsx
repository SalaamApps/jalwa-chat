import RemindersList from '../../../saved/RemindersList.tsx'
import TabScreen from '../../../shell/TabScreen.tsx'

const RemindersTab = () => (
  <TabScreen searchLabel='Search reminders'>{(search) => <RemindersList search={search} />}</TabScreen>
)

export default RemindersTab
