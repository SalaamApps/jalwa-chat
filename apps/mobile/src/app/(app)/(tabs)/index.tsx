import RoomList from '../../../rooms/RoomList.tsx'
import TabScreen from '../../../shell/TabScreen.tsx'

const RoomsTab = () => <TabScreen searchLabel='Search rooms'>{(search) => <RoomList search={search} />}</TabScreen>

export default RoomsTab
