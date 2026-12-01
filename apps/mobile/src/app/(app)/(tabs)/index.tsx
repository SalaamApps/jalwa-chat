import { useLocalSearchParams } from 'expo-router'

import RoomsWithSearch from '../../../search/RoomsWithSearch.tsx'
import TabScreen from '../../../shell/TabScreen.tsx'

const RoomsTab = () => {
  // A search asked for from elsewhere, such as a hashtag tapped in a room: its words, the room to look in, and when it
  // was asked, so the same tag tapped again searches again
  const {
    search: askedSearch,
    inRoom,
    askedAt,
  } = useLocalSearchParams<{ search?: string; inRoom?: string; askedAt?: string }>()

  return (
    <TabScreen searchLabel='Search rooms and messages'>
      {(search, { isFocused, setSearch }) => (
        <RoomsWithSearch
          search={search}
          isFocused={isFocused}
          setSearch={setSearch}
          asked={askedSearch ? { search: askedSearch, roomId: inRoom ?? null, at: askedAt ?? '' } : null}
        />
      )}
    </TabScreen>
  )
}

export default RoomsTab
