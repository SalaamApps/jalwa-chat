import { useLocalSearchParams } from 'expo-router'

import RoomsWithSearch from '../../../search/RoomsWithSearch.tsx'
import TabScreen from '../../../shell/TabScreen.tsx'

const RoomsTab = () => {
  // A search asked for from elsewhere, such as a hashtag tapped in a room: its words and the room to look in
  const { search: askedSearch, inRoom } = useLocalSearchParams<{ search?: string; inRoom?: string }>()

  return (
    <TabScreen searchLabel='Search rooms and messages'>
      {(search, { isFocused, setSearch }) => (
        <RoomsWithSearch
          search={search}
          isFocused={isFocused}
          setSearch={setSearch}
          asked={askedSearch ? { search: askedSearch, roomId: inRoom ?? null } : null}
        />
      )}
    </TabScreen>
  )
}

export default RoomsTab
