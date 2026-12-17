import groupBy from '@jalwa/client/groupBy'
import selectLinkedAccounts from '@jalwa/client/queries/selectLinkedAccounts'
import selectRoomAcknowledgements from '@jalwa/client/queries/selectRoomAcknowledgements'
import selectRoomAttachments from '@jalwa/client/queries/selectRoomAttachments'
import selectRoomForwards from '@jalwa/client/queries/selectRoomForwards'
import {
  selectRoomTaskRecipients,
  selectRoomTaskResponses,
  selectRoomTaskReviews,
  selectRoomTasks,
} from '@jalwa/client/queries/selectRoomTasks'
import selectOpenRoomTasks from '@jalwa/client/queries/selectOpenRoomTasks'
import selectThreadCounts from '@jalwa/client/queries/selectThreadCounts'
import selectUnheardVoiceNotes from '@jalwa/client/queries/selectUnheardVoiceNotes'
import { useQuery } from '@powersync/react'
import { useMemo } from 'react'

import useClientDatabase from './useClientDatabase.ts'
import useHiddenPeople from './useHiddenPeople.ts'
import usePinnedMessages from './usePinnedMessages.ts'
import usePreferences from './usePreferences.ts'
import useRoomCalendarEvents from './useRoomCalendarEvents.ts'
import useRoomPolls from './useRoomPolls.ts'
import useRoomReactions from './useRoomReactions.ts'
import useSavedMessages from './useSavedMessages.ts'

type UseRoomExtras = { roomId: string; workspaceId: string; userId: string }

/**
 * Everything hung off a room's messages, kept live: files, reactions, polls, events, tasks, the open ones and their answers, pins, saves,
 * forwards, reply counts and acknowledgements, each read once for the room and looked up by message, so each message renders without
 * its own queries. Rows left from the last room while the new queries run are never looked up, as their messages are
 * not shown.
 */
const useRoomExtras = ({ roomId, workspaceId, userId }: UseRoomExtras) => {
  const db = useClientDatabase()
  const { reactionsByMessage } = useRoomReactions(roomId)
  const { pollsByMessage } = useRoomPolls(roomId, userId)
  const eventsByMessage = useRoomCalendarEvents(roomId)
  const { pinned, pinnedIds, isLoading: isLoadingPins } = usePinnedMessages(roomId)
  const { savedByMessage } = useSavedMessages()
  const { hiddenUserIds } = useHiddenPeople()
  const { quickReactions } = usePreferences()
  const { data: attachments } = useQuery(selectRoomAttachments(db, { roomId }))
  const { data: forwards } = useQuery(selectRoomForwards(db, { roomId }))
  const { data: tasks } = useQuery(selectRoomTasks(db, { roomId }))
  const { data: openTasks } = useQuery(selectOpenRoomTasks(db, { roomId }))
  const { data: recipients } = useQuery(selectRoomTaskRecipients(db, { roomId }))
  const { data: responses } = useQuery(selectRoomTaskResponses(db, { roomId }))
  const { data: reviews } = useQuery(selectRoomTaskReviews(db, { roomId }))
  const { data: threadCounts } = useQuery(selectThreadCounts(db, { roomId }))
  const { data: linked } = useQuery(selectLinkedAccounts(db, { userId, workspaceId }))
  const { data: acknowledgements } = useQuery(selectRoomAcknowledgements(db, { roomId }))
  const { data: unheard } = useQuery(selectUnheardVoiceNotes(db, { roomId }))

  return useMemo(
    () => ({
      reactionsByMessage,
      attachmentsByMessage: groupBy(attachments, (row) => row.message_id),
      pollsByMessage,
      eventsByMessage,
      pinned,
      pinnedIds,
      isLoadingPins,
      savedByMessage,
      forwardsByMessage: new Map(forwards.map((row) => [row.message_id, row])),
      tasksByMessage: new Map(tasks.map((task) => [task.message_id, task])),
      openTasks,
      recipientsByTask: groupBy(recipients, (row) => row.todo_id),
      responsesByTask: groupBy(responses, (row) => row.todo_id),
      reviewsByTask: groupBy(reviews, (row) => row.todo_id),
      threadCountsByRoot: groupBy(threadCounts, (row) => row.thread_id),
      // Who has acknowledged each @important message
      acknowledgedByMessage: groupBy(acknowledgements, (row) => row.message_id),
      hiddenUserIds,
      // Voice notes replying to the person that they haven't played, by message, each marked until they do
      unheardMessageIds: new Set(unheard.map((row) => row.message_id)),
      // The accounts the person looks after, whom they act for on tasks
      linkedUserIds: linked.filter((row) => row.workspace_id === workspaceId).map((row) => row.user_id),
      quickReactions,
    }),
    [
      reactionsByMessage,
      attachments,
      pollsByMessage,
      eventsByMessage,
      pinned,
      pinnedIds,
      isLoadingPins,
      savedByMessage,
      forwards,
      tasks,
      openTasks,
      recipients,
      responses,
      reviews,
      threadCounts,
      acknowledgements,
      unheard,
      hiddenUserIds,
      linked,
      workspaceId,
      quickReactions,
    ],
  )
}

export type RoomExtras = ReturnType<typeof useRoomExtras>

export default useRoomExtras
