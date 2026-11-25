import RoomsWithSearch from '../../../search/RoomsWithSearch.tsx'
import TabScreen from '../../../shell/TabScreen.tsx'

const RoomsTab = () => (
  <TabScreen searchLabel='Search rooms and messages'>
    {(search, { isFocused, setSearch }) => (
      <RoomsWithSearch search={search} isFocused={isFocused} setSearch={setSearch} />
    )}
  </TabScreen>
)

export default RoomsTab
