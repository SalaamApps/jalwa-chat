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
  // The thread's replies, to tell whether there's work to hand in
  replies: { author_user_id: string; deleted_at: string | null }[]
}

const ACTION_LABELS = {
  hand_in: 'Hand in',
  take_back: 'Take it back',
}

/**
 * Above a private task thread's composer: where its person is with the task, and the button that moves it on. They
 * send their work in the thread, then hand it in here, and can take it back until it's reviewed. Whoever sent the task
 * approves or sends it back here.
 */
const TaskThreadBar = ({ todo, personId, extras, userId, canReview, nameOf, replies }: Props) => {
  const theme = useTheme()
  const db = useClientDatabase()
  const needsHandIn = Boolean(todo.needs_hand_in)
  const isClosed = Boolean(todo.closed_at)
  const state = taskStateOf(
    (extras.responsesByTask.get(todo.id) ?? []).find((response) => response.thread_user_id === personId),
    (extras.reviewsByTask.get(todo.id) ?? []).find((review) => review.thread_user_id === personId),
  )
  const isAnswerer = personId === userId || extras.linkedUserIds.includes(personId)
  const action = isAnswerer && !isClosed ? answerActionOf(needsHandIn, state) : null
  // The server takes a hand-in only once the person, or the main account answering for them, sent work in the thread
  const hasSentWork = replies.some(
    (reply) =>
      !reply.deleted_at &&
      (reply.author_user_id === personId || (personId !== userId && reply.author_user_id === userId)),
  )
  const canAct = action !== 'hand_in' || hasSentWork
  const hasAnswered = (extras.responsesByTask.get(todo.id) ?? []).some(
    (response) => response.thread_user_id === personId,
  )

  const answer = () => {
    if (!action) return
    const isDone = action === 'mark_done' || action === 'hand_in'
    setTaskDone(db, { todo, personId, userId, isDone }).catch((error: unknown) => {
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
        {action === 'hand_in' && !hasSentWork && (
          <Text style={[styles.hint, { color: theme.textMuted }]}>Send your work below, then hand it in.</Text>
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
      {(action === 'hand_in' || action === 'take_back') && (
        <Pressable
          testID={`task-bar-${action}`}
          disabled={!canAct}
          accessibilityRole='button'
          accessibilityLabel={`${personId === userId ? '' : `${nameOf(personId)}: `}${ACTION_LABELS[action]}`}
          accessibilityState={{ disabled: !canAct }}
          style={[styles.button, { backgroundColor: canAct ? theme.accent : theme.surface }]}
          onPress={answer}
        >
          <Text style={[styles.buttonText, { color: canAct ? theme.onAccent : theme.textMuted }]}>
            {ACTION_LABELS[action]}
          </Text>
        </Pressable>
      )}
      {canReview && !isAnswerer && hasAnswered && !isClosed && (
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
