import type { RoomTaskRow } from '@jalwa/client/queries/selectRoomTasks'
import { taskStateOf } from '@jalwa/client/taskState'
import closeTask from '@jalwa/client/writes/closeTask'
import reviewTask from '@jalwa/client/writes/reviewTask'
import setTaskDue from '@jalwa/client/writes/setTaskDue'
import useClientDatabase from '@jalwa/hooks/useClientDatabase'
import type { RoomExtras } from '@jalwa/hooks/useRoomExtras'
import { TodoReviewVerdict } from '@jalwa/shared/todos'
import { useState } from 'react'
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'

import taskStatusOf from '@jalwa/client/taskStatusOf'
import Avatar from '../components/Avatar.tsx'
import DateTimeSheet from '../components/DateTimeSheet.tsx'
import { formatWhen } from '@jalwa/client/dateTime'
import Sheet, { afterSheetCloses } from '../components/Sheet.tsx'
import SheetAction from '../components/SheetAction.tsx'
import useTheme from '../theme/useTheme.ts'

type Props = {
  todo: RoomTaskRow | null
  extras: RoomExtras
  userId: string
  nameOf: (userId: string) => string
  onOpenThread: (personId: string) => void
  onClose: () => void
}

const logFailure = (what: string) => (error: unknown) => {
  console.error(`[TASK] Could not ${what}`, error)
}

/**
 * A task's progress, for whoever sent it and the room's admins: everyone it asks and where they are, Approve or Send
 * back once they've answered, and each one's private thread. The due date and closing the task are here too.
 */
const TaskProgressSheet = ({ todo, extras, userId, nameOf, onOpenThread, onClose }: Props) => {
  const theme = useTheme()
  const db = useClientDatabase()
  // The due date's sheet opens once this one has gone, as iOS shows one sheet at a time
  const [dueStep, setDueStep] = useState<'closing' | 'open' | null>(null)
  // A task gone mid-way, such as its message deleted, leaves nothing to show the next one
  if (todo === null && dueStep !== null) setDueStep(null)
  const recipients = todo ? (extras.recipientsByTask.get(todo.id) ?? []) : []
  const responses = todo ? (extras.responsesByTask.get(todo.id) ?? []) : []
  const reviews = todo ? (extras.reviewsByTask.get(todo.id) ?? []) : []
  const needsHandIn = Boolean(todo?.needs_hand_in)
  const isClosed = Boolean(todo?.closed_at)

  const later = (open: () => void) => {
    onClose()
    afterSheetCloses(open)
  }

  return (
    <>
      <Sheet visible={todo !== null && dueStep === null} onClose={onClose}>
        <Text style={[styles.title, { color: theme.text }]}>{needsHandIn ? 'Handed in' : 'Done'}</Text>
        <ScrollView style={styles.people}>
          {recipients.map((recipient) => {
            const personId = recipient.user_id
            const state = taskStateOf(
              responses.find((response) => response.thread_user_id === personId),
              reviews.find((review) => review.thread_user_id === personId),
            )
            const hasAnswered = responses.some((response) => response.thread_user_id === personId)
            const name = nameOf(personId)
            return (
              <View key={personId} style={[styles.person, { borderBottomColor: theme.line }]}>
                <Avatar name={name} size={36} />
                <View style={styles.personText}>
                  <Text style={[styles.name, { color: theme.text }]}>{name}</Text>
                  <Text style={{ color: theme.textMuted }}>{taskStatusOf(needsHandIn, state)}</Text>
                </View>
                {todo && hasAnswered && !isClosed && state !== TodoReviewVerdict.approved && (
                  <Pressable
                    testID={`task-approve-${name}`}
                    accessibilityRole='button'
                    accessibilityLabel={`Approve ${name}`}
                    hitSlop={6}
                    onPress={() => {
                      reviewTask(db, { todo, personId, userId, verdict: TodoReviewVerdict.approved }).catch(
                        logFailure('approve it'),
                      )
                    }}
                  >
                    <Text style={[styles.action, { color: theme.accent }]}>Approve</Text>
                  </Pressable>
                )}
                {todo && hasAnswered && !isClosed && state !== TodoReviewVerdict.returned && (
                  <Pressable
                    testID={`task-return-${name}`}
                    accessibilityRole='button'
                    accessibilityLabel={`Send ${name}'s back`}
                    hitSlop={6}
                    onPress={() => {
                      reviewTask(db, { todo, personId, userId, verdict: TodoReviewVerdict.returned }).catch(
                        logFailure('send it back'),
                      )
                    }}
                  >
                    <Text style={[styles.action, { color: theme.accent }]}>Send back</Text>
                  </Pressable>
                )}
                <Pressable
                  testID={`task-open-thread-${name}`}
                  accessibilityRole='button'
                  accessibilityLabel={`${name}'s thread`}
                  hitSlop={6}
                  onPress={() => {
                    onClose()
                    onOpenThread(personId)
                  }}
                >
                  <Text style={[styles.action, { color: theme.accent }]}>Thread</Text>
                </Pressable>
              </View>
            )
          })}
        </ScrollView>
        {todo && !isClosed && (
          <>
            <SheetAction
              testID='task-change-due'
              icon='calendar-outline'
              label={todo.due_at ? `Due ${formatWhen(new Date(todo.due_at), new Date())}. Change` : 'Set a due date'}
              onPress={() => {
                setDueStep('closing')
                afterSheetCloses(() => {
                  setDueStep('open')
                })
              }}
            />
            <SheetAction
              testID='task-close'
              icon='checkmark-circle-outline'
              label='Close the task'
              onPress={() => {
                later(() => {
                  Alert.alert('Close this task?', 'Nobody can answer it once it is closed.', [
                    { text: 'Keep it open', style: 'cancel' },
                    { text: 'Close', onPress: () => void closeTask(db, todo.id).catch(logFailure('close it')) },
                  ])
                })
              }}
            />
          </>
        )}
      </Sheet>
      <DateTimeSheet
        visible={todo !== null && dueStep === 'open'}
        title='Due'
        verb='Due'
        initial={todo?.due_at && new Date(todo.due_at) > new Date() ? new Date(todo.due_at) : undefined}
        onPick={(time) => {
          if (todo) setTaskDue(db, todo.id, time.toISOString()).catch(logFailure('change the due date'))
          setDueStep(null)
          onClose()
        }}
        onClose={() => {
          setDueStep(null)
          onClose()
        }}
      />
    </>
  )
}

export default TaskProgressSheet

const styles = StyleSheet.create({
  title: { fontSize: 18, fontWeight: '700', paddingHorizontal: 8, paddingTop: 6 },
  people: { maxHeight: 380 },
  person: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 8,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  personText: { flex: 1, minWidth: 0 },
  name: { fontSize: 16, fontWeight: '500' },
  action: { fontWeight: '600' },
})
