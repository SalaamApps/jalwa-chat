import useWorkspaceRooms from '@jalwa/hooks/useWorkspaceRooms'
import { FORWARD_ROOMS_MAX } from '@jalwa/shared/limits'
import { RoomKind } from '@jalwa/shared/rooms'
import { useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text } from 'react-native'

import useAction from '../api/useAction.ts'
import { useSession } from '../auth/SessionContext.tsx'
import Button from '../components/Button.tsx'
import ErrorText from '../components/ErrorText.tsx'
import Icon from '../components/Icon.tsx'
import Sheet from '../components/Sheet.tsx'
import useTheme from '../theme/useTheme.ts'

type Props = {
  // Oldest first, as each room gets them in this order
  messageIds: string[] | null
  workspaceId: string
  onClose: () => void
  onForwarded?: () => void
}

/**
 * Forwards a message, or several selected together, to up to five of the person's rooms in the workspace, all at once or none. The server checks they
 * may post in each, and that the message's room allows forwarding.
 */
const ForwardSheet = ({ messageIds, workspaceId, onClose, onForwarded }: Props) => {
  const theme = useTheme()
  const { request } = useSession()
  const { rooms } = useWorkspaceRooms({ workspaceId, kind: RoomKind.room, isJoined: true })
  const { run, busy, error } = useAction()
  const [chosen, setChosen] = useState<string[]>([])

  const handleClose = () => {
    setChosen([])
    onClose()
  }

  const handleForward = () =>
    run(async () => {
      await request('/messages/forward', { method: 'POST', body: { messageIds, roomIds: chosen } })
      handleClose()
      onForwarded?.()
    })

  return (
    <Sheet visible={messageIds !== null} onClose={handleClose}>
      <Text style={[styles.title, { color: theme.text }]}>
        {messageIds && messageIds.length > 1 ? `Forward ${messageIds.length} messages to` : 'Forward to'}
      </Text>
      <Text style={[styles.hint, { color: theme.textMuted }]}>Pick up to {FORWARD_ROOMS_MAX} rooms.</Text>
      <ScrollView style={styles.rooms}>
        {rooms.map((room) => {
          const isChosen = chosen.includes(room.room_id)
          const isFull = !isChosen && chosen.length >= FORWARD_ROOMS_MAX
          return (
            <Pressable
              key={room.room_id}
              testID={`forward-${room.name}`}
              accessibilityRole='checkbox'
              accessibilityState={{ checked: isChosen, disabled: isFull }}
              disabled={isFull}
              style={[styles.room, isFull && styles.disabled]}
              onPress={() => {
                setChosen((current) =>
                  isChosen ? current.filter((roomId) => roomId !== room.room_id) : [...current, room.room_id],
                )
              }}
            >
              <Icon
                name={isChosen ? 'checkmark-circle' : 'ellipse-outline'}
                size={22}
                color={isChosen ? theme.accent : theme.textMuted}
              />
              <Text style={[styles.roomName, { color: theme.text }]} numberOfLines={1}>
                {room.name}
              </Text>
            </Pressable>
          )
        })}
      </ScrollView>
      <ErrorText message={error} />
      <Button
        testID='forward-send'
        label={chosen.length > 1 ? `Forward to ${chosen.length} rooms` : 'Forward'}
        busy={busy}
        disabled={chosen.length === 0}
        onPress={() => void handleForward()}
      />
    </Sheet>
  )
}

export default ForwardSheet

const styles = StyleSheet.create({
  title: { fontSize: 18, fontWeight: '700', paddingHorizontal: 8, paddingTop: 6 },
  hint: { fontSize: 14, paddingHorizontal: 8 },
  rooms: { maxHeight: 360 },
  room: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 8, paddingVertical: 10 },
  roomName: { flex: 1, fontSize: 16 },
  disabled: { opacity: 0.4 },
})
