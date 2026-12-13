import useLabels from '@jalwa/hooks/useLabels'
import useWorkspaceRooms from '@jalwa/hooks/useWorkspaceRooms'
import { RoomKind } from '@jalwa/shared/rooms'

import MultiPicker from '../components/MultiPicker.tsx'
import { useNavigation } from '../screens/NavigationContext.tsx'

type Props = {
  roomIds: string[]
  labelIds: string[]
  onRoomIdsChange: (roomIds: string[]) => void
  onLabelIdsChange: (labelIds: string[]) => void
}

// The rooms and labels someone new starts with, for an invite or a managed account
const PeoplePickers = ({ roomIds, labelIds, onRoomIdsChange, onLabelIdsChange }: Props) => {
  const { workspace } = useNavigation()
  const { rooms } = useWorkspaceRooms({ workspaceId: workspace.id, kind: RoomKind.room })
  const { peopleLabels } = useLabels({ organisationId: workspace.organisation_id, workspaceId: workspace.id })

  return (
    <>
      <MultiPicker
        label='Labels'
        addLabel='Add a label'
        options={peopleLabels.map((label) => ({ id: label.id, name: label.name }))}
        value={labelIds}
        onChange={onLabelIdsChange}
      />
      <MultiPicker
        label='Rooms, besides those their labels bring'
        addLabel='Add a room'
        options={rooms.map((room) => ({ id: room.room_id, name: room.name }))}
        value={roomIds}
        onChange={onRoomIdsChange}
      />
    </>
  )
}

export default PeoplePickers
