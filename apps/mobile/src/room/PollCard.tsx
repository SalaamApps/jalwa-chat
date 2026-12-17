import { isPollClosed, pickPollOption, type PollResults } from '@jalwa/client/pollResults'
import castVote from '@jalwa/client/writes/castVote'
import closePoll from '@jalwa/client/writes/closePoll'
import useCallAt from '@jalwa/hooks/useCallAt'
import useClientDatabase from '@jalwa/hooks/useClientDatabase'
import { useCallback, useState } from 'react'
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native'

import { formatWhen } from '@jalwa/client/dateTime'
import Icon from '../components/Icon.tsx'

type Props = {
  poll: PollResults
  roomId: string
  workspaceId: string
  userId: string
  // Its author or an admin, who may close it early
  canClose: boolean
  canVote: boolean
  // In a room that hides its members, for anyone but its admins: their device holds no vote but their own
  areResultsHidden: boolean
  // The bubble's colours, as a card sits inside the bubble
  textColor: string
  mutedColor: string
  accent: string
  onShowVotes: () => void
}

/**
 * A poll's options in its message, under the question the bubble shows: each option with its votes as a bar, the person's own ticked. Tapping votes, tapping their
 * choice again takes it back, and in a poll of one choice another moves it. A closed poll keeps its results. Where
 * results are hidden, the person sees only their own choice. One that asks people to vote counts how many of them have.
 */
const PollCard = ({
  poll,
  roomId,
  workspaceId,
  userId,
  canClose,
  canVote,
  areResultsHidden,
  textColor,
  mutedColor,
  accent,
  onShowVotes,
}: Props) => {
  const db = useClientDatabase()
  // A poll closing on time shows it without waiting for the rows to change
  const [now, setNow] = useState(() => new Date())
  useCallAt(
    poll.closes_at ? new Date(poll.closes_at) : null,
    useCallback(() => {
      setNow(new Date())
    }, []),
  )
  const isClosed = isPollClosed(poll, now)
  const total = areResultsHidden ? 0 : poll.options.reduce((sum, option) => sum + option.votes, 0)
  const isOpenToVote = canVote && !isClosed
  const askedCount = poll.askedVotedCount + poll.waitingUserIds.length
  const isAsking = Boolean(poll.asks_votes) && !areResultsHidden && askedCount > 0
  const isAskingMe = Boolean(poll.asks_votes) && !isClosed && poll.waitingUserIds.includes(userId)
  let counted = total === 1 ? '1 vote' : `${total} votes`
  if (isAsking) counted = `${poll.askedVotedCount} of ${askedCount} voted`

  let ending = poll.allows_multiple ? 'Pick any' : 'Pick one'
  if (isClosed) ending = 'Closed'
  else if (poll.closes_at) ending = `${ending}. Closes ${formatWhen(new Date(poll.closes_at), new Date())}`

  return (
    <View style={styles.card}>
      {isAskingMe && <Text style={[styles.hint, styles.action, { color: accent }]}>You’re asked to vote</Text>}
      {poll.options.map((option) => {
        const isMine = poll.myOptionIds.includes(option.id)
        const share = total > 0 ? option.votes / total : 0
        return (
          <Pressable
            key={option.id}
            testID={`poll-option-${option.text}`}
            style={styles.option}
            accessibilityRole={poll.allows_multiple ? 'checkbox' : 'radio'}
            accessibilityState={{ checked: isMine, disabled: !isOpenToVote }}
            accessibilityLabel={
              areResultsHidden
                ? option.text
                : `${option.text}, ${option.votes === 1 ? '1 vote' : `${option.votes} votes`}`
            }
            disabled={!isOpenToVote}
            onPress={() => {
              castVote(db, {
                pollId: poll.id,
                roomId,
                workspaceId,
                userId,
                optionIds: pickPollOption(Boolean(poll.allows_multiple), poll.myOptionIds, option.id),
              }).catch((error: unknown) => {
                console.error('[POLL] Could not vote', error)
              })
            }}
          >
            <View style={styles.line}>
              <Icon
                name={isMine ? 'checkmark-circle' : 'ellipse-outline'}
                size={18}
                color={isMine ? accent : mutedColor}
              />
              <Text style={[styles.optionText, { color: textColor, fontWeight: isMine ? '700' : '400' }]}>
                {option.text}
              </Text>
              {!areResultsHidden && <Text style={{ color: mutedColor }}>{option.votes}</Text>}
            </View>
            {!areResultsHidden && (
              <View style={[styles.track, { backgroundColor: `${mutedColor}33` }]}>
                <View style={[styles.fill, { width: `${share * 100}%`, backgroundColor: accent }]} />
              </View>
            )}
          </Pressable>
        )
      })}
      <Text style={[styles.hint, { color: mutedColor }]}>
        {ending}. {areResultsHidden && 'Only the room’s admins see the results'}
        {!areResultsHidden && counted}
      </Text>
      <View style={styles.actions}>
        {(total > 0 || isAsking) && (
          <Pressable testID='poll-votes' accessibilityRole='button' hitSlop={8} onPress={onShowVotes}>
            <Text style={[styles.hint, styles.action, { color: accent }]}>See votes</Text>
          </Pressable>
        )}
        {canClose && !isClosed && (
          <Pressable
            testID='poll-close'
            accessibilityRole='button'
            hitSlop={8}
            onPress={() => {
              Alert.alert('Close this poll?', 'Nobody can vote once it is closed. The results stay.', [
                { text: 'Keep it open', style: 'cancel' },
                {
                  text: 'Close',
                  onPress: () => {
                    closePoll(db, poll.id).catch((error: unknown) => {
                      console.error('[POLL] Could not close it', error)
                    })
                  },
                },
              ])
            }}
          >
            <Text style={[styles.hint, styles.action, { color: accent }]}>Close poll</Text>
          </Pressable>
        )}
      </View>
    </View>
  )
}

export default PollCard

const styles = StyleSheet.create({
  card: { gap: 8, marginTop: 4, minWidth: 220 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  option: { gap: 4, paddingVertical: 2 },
  optionText: { flex: 1, fontSize: 15 },
  track: { height: 6, borderRadius: 3, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3 },
  // Under the summary, as a row beside it would widen the bubble past the screen rather than wrap the summary
  actions: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  hint: { fontSize: 12 },
  action: { fontWeight: '600' },
})
