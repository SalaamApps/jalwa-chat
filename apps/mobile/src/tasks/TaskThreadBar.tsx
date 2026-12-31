import type { RoomTaskRow } from '@jalwa/client/queries/selectRoomTasks'
import { answerActionOf, taskStateOf } from '@jalwa/client/taskState'
import reviewTask from '@jalwa/client/writes/reviewTask'
import setTaskDone from '@jalwa/client/writes/setTaskDone'
import useClientDatabase from '@jalwa/hooks/useClientDatabase'
import type { RoomExtras } from '@jalwa/hooks/useRoomExtras'
import { TodoReviewVerdict } from '@jalwa/shared/todos'
import { Pressable, StyleSheet, Text, View } from 'react-native'

import taskStatusOf from '@jalwa/client/taskStatusOf'
import useTheme from '../theme/useTheme.ts'
import DoneButton from './DoneButton.tsx'

type Props = {
  todo: RoomTaskRow
  // Whose private thread this is
  personId: string
  extras: RoomExtras
  userId: string
  canReview: boolean
  nameOf: (userId: string) => string
}

/**
 * Above a private task thread's composer: where its person is with the task, and the button that moves it on. What they
 * send in the thread hands it in, and they can take it back here until it's reviewed. Whoever sent the task approves or
 * sends it back here.
 */
const TaskThreadBar = ({ todo, personId, extras, userId, canReview, nameOf }: Props) => {
  const theme = useTheme()
  const db = useClientDatabase()
  const needsHandIn = Boolean(todo.needs_hand_in)
  const isClosed = Boolean(todo.closed_at)
  const state = taskStateOf(
    (extras.responsesByTask.get(todo.id) ?? []).find((response) => response.thread_user_id === personId),
    (extras.reviewsByTask.get(todo.id) ?? []).find((review) => review.thread_user_id === personId),
  )
  const isAnswerer = personId === userId || extras.linkedUserIds.includes(personId)
  // Nobody reviews their own work, but a sender who asked themselves has nobody else to
  const isSender = todo.sender_user_id === userId
  const action = isAnswerer && !isClosed ? answerActionOf(needsHandIn, state) : null
  const hasAnswered = (extras.responsesByTask.get(todo.id) ?? []).some(
    (response) => response.thread_user_id === personId,
  )

  const answer = () => {
    if (!action) return
    setTaskDone(db, { todo, personId, userId, isDone: action === 'mark_done' }).catch((error: unknown) => {
      console.error('[TASK] Could not answer it', error)
    })
  }

  const review = (verdict: TodoReviewVerdict) => {
    reviewTask(db, { todo, personId, userId, verdict }).catch((error: unknown) => {
      console.error('[TASK] Could not review it', error)
    })
  }

  return (
    <View style={[styles.bar, { borderTopColor: theme.line, backgroundColor: theme.background }]}>
      <View style={styles.text}>
        <Text style={[styles.status, { color: theme.text }]}>
          {isAnswerer && personId === userId ? '' : `${nameOf(personId)}: `}
          {taskStatusOf(needsHandIn, state)}
        </Text>
        {action === 'hand_in' && (
          <Text style={[styles.hint, { color: theme.textMuted }]}>Send your work below to hand it in.</Text>
        )}
      </View>
      {(action === 'mark_done' || action === 'mark_not_done') && (
        <DoneButton
          testID={`task-bar-${action}`}
          who={personId === userId ? undefined : nameOf(personId)}
          isDone={action === 'mark_not_done'}
          textColor={theme.text}
          mutedColor={theme.textMuted}
          accent={theme.accent}
          fillTextColor={theme.onAccent}
          onPress={answer}
        />
      )}
      {action === 'take_back' && (
        <Pressable
          testID='task-bar-take_back'
          accessibilityRole='button'
          accessibilityLabel={`${personId === userId ? '' : `${nameOf(personId)}: `}Take it back`}
          style={[styles.button, { backgroundColor: theme.accent }]}
          onPress={answer}
        >
          <Text style={[styles.buttonText, { color: theme.onAccent }]}>Take it back</Text>
        </Pressable>
      )}
      {canReview && (!isAnswerer || isSender) && hasAnswered && !isClosed && (
        <View style={styles.reviews}>
          {state !== TodoReviewVerdict.approved && (
            <Pressable
              testID='task-bar-approve'
              accessibilityRole='button'
              style={[styles.button, { backgroundColor: theme.accent }]}
              onPress={() => {
                review(TodoReviewVerdict.approved)
              }}
            >
              <Text style={[styles.buttonText, { color: theme.onAccent }]}>Approve</Text>
            </Pressable>
          )}
          {state !== TodoReviewVerdict.returned && (
            <Pressable
              testID='task-bar-return'
              accessibilityRole='button'
              style={[styles.button, { borderWidth: 1, borderColor: theme.accent }]}
              onPress={() => {
                review(TodoReviewVerdict.returned)
              }}
            >
              <Text style={[styles.buttonText, { color: theme.accent }]}>Send back</Text>
            </Pressable>
          )}
        </View>
      )}
    </View>
  )
}

export default TaskThreadBar

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  text: { flex: 1, minWidth: 0 },
  status: { fontSize: 15, fontWeight: '600' },
  hint: { fontSize: 13 },
  reviews: { flexDirection: 'row', gap: 8 },
  button: { borderRadius: 18, paddingHorizontal: 14, paddingVertical: 8 },
  buttonText: { fontWeight: '700' },
})
