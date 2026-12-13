import type { RoomTaskRow } from '@jalwa/client/queries/selectRoomTasks'
import { answerActionOf, isAnswered, taskStateOf } from '@jalwa/client/taskState'
import setTaskDone from '@jalwa/client/writes/setTaskDone'
import useClientDatabase from '@jalwa/hooks/useClientDatabase'
import type { RoomExtras } from '@jalwa/hooks/useRoomExtras'
import { Pressable, StyleSheet, Text, View } from 'react-native'

import taskStatusOf from '@jalwa/client/taskStatusOf'
import { formatWhen } from '@jalwa/client/dateTime'
import Icon from '../components/Icon.tsx'

type Props = {
  todo: RoomTaskRow
  extras: RoomExtras
  userId: string
  nameOf: (userId: string) => string
  // Whoever sent it or runs the room, who see everyone's progress
  canReview: boolean
  onOpenThread: (personId: string) => void
  onShowProgress: () => void
  textColor: string
  mutedColor: string
  accent: string
  // The text on a filled button, which is the accent on another's message and white on the person's own
  fillTextColor: string
}

/**
 * A task in its message: what kind, when it's due, and how many have done it. Each person the reader answers for, them
 * and the accounts they look after, gets their status and their button: Mark done for a plain task, or their private
 * thread for a hand-in, where Hand in waits. Whoever sent it, and the room's admins, see how many have answered and
 * tap it for everyone's; others' phones hold only their own answers, so nobody else sees a count.
 */
const TaskCard = (props: Props) => {
  const { todo, extras, userId, textColor, mutedColor, accent } = props
  const db = useClientDatabase()
  const recipients = extras.recipientsByTask.get(todo.id) ?? []
  const responses = extras.responsesByTask.get(todo.id) ?? []
  const reviews = extras.reviewsByTask.get(todo.id) ?? []
  const needsHandIn = Boolean(todo.needs_hand_in)
  const isClosed = Boolean(todo.closed_at)
  const stateOf = (personId: string) =>
    taskStateOf(
      responses.find((response) => response.thread_user_id === personId),
      reviews.find((review) => review.thread_user_id === personId),
    )
  // The reader, and the accounts they look after, wherever the task asks them
  const actsFor = [userId, ...extras.linkedUserIds].filter((personId) =>
    recipients.some((recipient) => recipient.user_id === personId),
  )
  const answered = recipients.filter((recipient) => isAnswered(stateOf(recipient.user_id))).length
  const progress = `${answered} of ${recipients.length} ${needsHandIn ? 'handed in' : 'done'}`

  return (
    <View style={styles.card}>
      <View style={styles.line}>
        <Icon name={needsHandIn ? 'document-attach-outline' : 'checkbox-outline'} size={16} color={accent} />
        <Text style={[styles.kind, { color: accent }]}>{needsHandIn ? 'Hand in' : 'Task'}</Text>
        {todo.due_at && (
          <Text style={{ color: mutedColor }}>· due {formatWhen(new Date(todo.due_at), new Date())}</Text>
        )}
        {isClosed && <Text style={{ color: mutedColor }}>· closed</Text>}
      </View>
      {props.canReview ? (
        <Pressable
          testID={`task-progress-${todo.id}`}
          style={styles.line}
          accessibilityRole='button'
          accessibilityHint="Shows everyone's progress"
          hitSlop={6}
          onPress={props.onShowProgress}
        >
          <Text style={[styles.progress, { color: accent }]}>{progress}</Text>
          <Icon name='chevron-forward' size={14} color={accent} />
        </Pressable>
      ) : null}
      {actsFor.map((personId) => {
        const state = stateOf(personId)
        const action = isClosed ? null : answerActionOf(needsHandIn, state)
        const who = personId === userId ? 'You' : props.nameOf(personId).split(' ')[0]
        const isFilled = action === 'mark_done' || action === 'hand_in'
        let threadLabel = personId === userId ? 'Your thread' : `${who}'s thread`
        if (needsHandIn && isFilled) threadLabel = 'Hand in'
        return (
          <View key={personId} style={styles.person}>
            <Text style={{ color: textColor }}>
              {actsFor.length > 1 || personId !== userId ? `${who}: ` : ''}
              {taskStatusOf(needsHandIn, state)}
            </Text>
            <View style={styles.buttons}>
              {action && !needsHandIn && (
                <Pressable
                  testID={`task-${action}-${personId}`}
                  accessibilityLabel={`${personId === userId ? '' : `${who}: `}${action === 'mark_done' ? 'Mark done' : 'Mark not done'}`}
                  style={[styles.button, { backgroundColor: isFilled ? accent : 'transparent', borderColor: accent }]}
                  accessibilityRole='button'
                  onPress={() => {
                    setTaskDone(db, { todo, personId, userId, isDone: action === 'mark_done' }).catch(
                      (error: unknown) => {
                        console.error('[TASK] Could not answer it', error)
                      },
                    )
                  }}
                >
                  <Text style={[styles.buttonText, { color: isFilled ? props.fillTextColor : textColor }]}>
                    {action === 'mark_done' ? 'Mark done' : 'Mark not done'}
                  </Text>
                </Pressable>
              )}
              <Pressable
                testID={`task-thread-${personId}`}
                style={[
                  styles.button,
                  { backgroundColor: needsHandIn && isFilled ? accent : 'transparent', borderColor: accent },
                ]}
                accessibilityRole='button'
                onPress={() => {
                  props.onOpenThread(personId)
                }}
              >
                <Text style={[styles.buttonText, { color: needsHandIn && isFilled ? props.fillTextColor : textColor }]}>
                  {threadLabel}
                </Text>
              </Pressable>
            </View>
          </View>
        )
      })}
    </View>
  )
}

export default TaskCard

const styles = StyleSheet.create({
  card: { gap: 6, marginTop: 6, minWidth: 220 },
  line: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 4 },
  kind: { fontWeight: '700' },
  progress: { fontWeight: '600' },
  person: { gap: 6 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  button: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 6 },
  buttonText: { fontWeight: '600' },
})
