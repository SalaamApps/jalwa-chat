import { RoomHistory } from '@jalwa/shared/rooms'

import { Label } from '../components/ui/label.tsx'
import { Switch } from '../components/ui/switch.tsx'

type Props = {
  value: RoomHistory
  onChange: (history: RoomHistory) => void
}

// Whether people brought into a room see what was said before they came
const HistorySwitch = ({ value, onChange }: Props) => (
  <div className='flex items-center gap-3 rounded-lg bg-muted px-3 py-2.5'>
    <Label htmlFor='room-history' className='flex-1 font-normal'>
      They see messages from before they joined
    </Label>
    <Switch
      id='room-history'
      checked={value === RoomHistory.full}
      onCheckedChange={(isChecked) => {
        onChange(isChecked ? RoomHistory.full : RoomHistory.fromJoining)
      }}
    />
  </div>
)

export default HistorySwitch
