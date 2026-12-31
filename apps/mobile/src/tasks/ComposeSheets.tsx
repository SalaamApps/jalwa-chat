import { type CalendarEvent, endTimesAfter, eventProblemOf } from '@jalwa/client/calendarEvents'
import { toMessageContent } from '@jalwa/client/mentionText'
import type { RoomMemberRow } from '@jalwa/client/queries/selectRoomMembers'
import postMessage from '@jalwa/client/writes/postMessage'
import updateCalendarEvent from '@jalwa/client/writes/updateCalendarEvent'
import useClientDatabase from '@jalwa/hooks/useClientDatabase'
import { DEFAULT_EVENT_REMINDERS, EVENT_REMINDER_MINUTES, EVENT_REMINDER_WORDS } from '@jalwa/shared/calendarEvents'
import {
  EVENT_LOCATION_MAX_LENGTH,
  EVENT_REMINDERS_MAX,
  EVENT_TITLE_MAX_LENGTH,
  POLL_OPTIONS_MAX,
  TODO_CHOSEN_PEOPLE_MAX,
} from '@jalwa/shared/limits'
import { useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native'

import pollProblemOf from '@jalwa/client/pollProblemOf'
import Button from '../components/Button.tsx'
import { DateTimePicker } from '../components/DateTimeSheet.tsx'
import { formatWhen, suggestedTimes, tomorrowMorning } from '@jalwa/client/dateTime'
import ErrorText from '../components/ErrorText.tsx'
import Icon from '../components/Icon.tsx'
import Sheet from '../components/Sheet.tsx'
import TextField from '../components/TextField.tsx'
import useTheme from '../theme/useTheme.ts'

type Room = { roomId: string; workspaceId: string; userId: string }

const SwitchRow = ({
  testID,
  label,
  value,
  onChange,
}: {
  testID: string
  label: string
  value: boolean
  onChange: (value: boolean) => void
}) => {
  const theme = useTheme()
  return (
    <View style={styles.switchRow}>
      <Text style={[styles.switchLabel, { color: theme.text }]}>{label}</Text>
      <Switch
        testID={testID}
        accessibilityLabel={label}
        value={value}
        onValueChange={onChange}
        trackColor={{ true: theme.accent }}
      />
    </View>
  )
}

// A time chosen in a form: off, or the wheels under a switch, with a word when it has gone by
const TimeSwitch = ({
  testID,
  label,
  time,
  onChange,
}: {
  testID: string
  label: string
  time: Date | null
  onChange: (time: Date | null) => void
}) => {
  const theme = useTheme()
  return (
    <View style={styles.section}>
      <SwitchRow
        testID={testID}
        label={time ? `${label} ${formatWhen(time, new Date())}` : label}
        value={time !== null}
        onChange={(isOn) => {
          onChange(isOn ? tomorrowMorning(new Date()) : null)
        }}
      />
      {time && (
        <DateTimePicker
          value={time}
          onChange={(change) => {
            onChange(change(time))
          }}
        />
      )}
      {time && time <= new Date() && <Text style={{ color: theme.danger }}>Pick a time still to come.</Text>}
    </View>
  )
}

type ChosenPeopleProps = {
  testID: string
  // The person, who is shown as "You"
  userId: string
  people: RoomMemberRow[]
  value: string[]
  onChange: (userIds: string[]) => void
}

// The people to tick who a task or poll asks, the person among them
const ChosenPeople = ({ testID, userId, people, value, onChange }: ChosenPeopleProps) => {
  const theme = useTheme()
  return people.map((member) => {
    const isChosen = value.includes(member.user_id)
    return (
      <Pressable
        key={member.user_id}
        testID={`${testID}-${member.name ?? ''}`}
        accessibilityRole='checkbox'
        accessibilityState={{ checked: isChosen }}
        style={styles.person}
        onPress={() => {
          onChange(isChosen ? value.filter((personId) => personId !== member.user_id) : [...value, member.user_id])
        }}
      >
        <Icon
          name={isChosen ? 'checkmark-circle' : 'ellipse-outline'}
          size={22}
          color={isChosen ? theme.accent : theme.textMuted}
        />
        <Text style={[styles.personName, { color: theme.text }]}>
          {member.user_id === userId ? 'You' : (member.name ?? 'Someone')}
        </Text>
      </Pressable>
    )
  })
}

type PollSheetProps = {
  room: Room
  // The room's people, to ask some by name
  members: RoomMemberRow[]
  // Asking is setting people something to do, so it takes what setting a task does
  canAsk: boolean
  visible: boolean
  onClose: () => void
}

/**
 * A poll's sheet: the question, up to ten answers, whether people may pick more than one, when it closes, if ever, and
 * whether it asks everyone in the room or chosen people to vote, as a task does. It posts as a message with its poll,
 * together.
 */
export const PollSheet = ({ room, members, canAsk, visible, onClose }: PollSheetProps) => {
  const theme = useTheme()
  const db = useClientDatabase()
  const [question, setQuestion] = useState('')
  const [options, setOptions] = useState(['', ''])
  const [allowsMultiple, setAllowsMultiple] = useState(false)
  const [closesAt, setClosesAt] = useState<Date | null>(null)
  const [asksVotes, setAsksVotes] = useState(false)
  const [isEveryone, setEveryone] = useState(true)
  const [chosen, setChosen] = useState<string[]>([])
  const [problem, setProblem] = useState<string | null>(null)
  const people = [...members].sort((a, b) => Number(b.user_id === room.userId) - Number(a.user_id === room.userId))

  const handleClose = () => {
    setQuestion('')
    setOptions(['', ''])
    setAllowsMultiple(false)
    setClosesAt(null)
    setAsksVotes(false)
    setEveryone(true)
    setChosen([])
    setProblem(null)
    onClose()
  }

  const handleSend = () => {
    const isChoosing = asksVotes && !isEveryone
    let found = pollProblemOf(question, options)
    if (!found && closesAt && closesAt <= new Date()) found = 'Pick a closing time still to come.'
    if (!found && isChoosing && chosen.length === 0) found = 'Pick who it asks.'
    if (!found && isChoosing && chosen.length > TODO_CHOSEN_PEOPLE_MAX) {
      found = `Pick up to ${TODO_CHOSEN_PEOPLE_MAX} people, or ask everyone in the room.`
    }
    if (found) {
      setProblem(found)
      return
    }
    // None chosen asks everyone in the room
    const askedPeople = isEveryone ? [] : chosen
    postMessage(db, {
      ...room,
      content: '',
      poll: {
        question: question.trim(),
        options: options.map((option) => option.trim()).filter(Boolean),
        allowsMultiple,
        closesAt: closesAt?.toISOString() ?? null,
        askedUserIds: asksVotes ? askedPeople : null,
      },
    }).catch((error: unknown) => {
      console.error('[POLL] Could not write it', error)
    })
    handleClose()
  }

  return (
    <Sheet visible={visible} onClose={handleClose}>
      <ScrollView style={styles.footedForm} keyboardShouldPersistTaps='handled'>
        <Text style={[styles.title, { color: theme.text }]}>New poll</Text>
        <TextField testID='poll-question' label='Question' value={question} onChangeText={setQuestion} />
        <Text style={[styles.label, { color: theme.textMuted }]}>Answers</Text>
        {options.map((option, index) => (
          <View key={index} style={styles.optionRow}>
            <TextInput
              testID={`poll-answer-${index + 1}`}
              accessibilityLabel={`Answer ${index + 1}`}
              placeholder={`Answer ${index + 1}`}
              placeholderTextColor={theme.textMuted}
              style={[styles.optionInput, { color: theme.text, backgroundColor: theme.surface }]}
              value={option}
              onChangeText={(text) => {
                setOptions((current) => current.map((value, at) => (at === index ? text : value)))
              }}
            />
            {options.length > 2 && (
              <Pressable
                accessibilityRole='button'
                accessibilityLabel={`Remove answer ${index + 1}`}
                hitSlop={8}
                onPress={() => {
                  setOptions((current) => current.filter((_, at) => at !== index))
                }}
              >
                <Icon name='close-circle' size={22} color={theme.textMuted} />
              </Pressable>
            )}
          </View>
        ))}
        {/* shortcut: answers keep the order they were written in; add dragging to reorder if people ask for it */}
        {options.length < POLL_OPTIONS_MAX && (
          <Pressable
            testID='poll-add-answer'
            accessibilityRole='button'
            style={styles.add}
            onPress={() => {
              setOptions((current) => [...current, ''])
            }}
          >
            <Icon name='add' size={18} color={theme.accent} />
            <Text style={{ color: theme.accent, fontWeight: '600' }}>Add an answer</Text>
          </Pressable>
        )}
        <SwitchRow
          testID='poll-multiple'
          label='People can pick more than one'
          value={allowsMultiple}
          onChange={setAllowsMultiple}
        />
        {canAsk && (
          <SwitchRow testID='poll-asks' label='Ask people to vote' value={asksVotes} onChange={setAsksVotes} />
        )}
        {asksVotes && (
          <>
            <Text style={[styles.hint, { color: theme.textMuted }]}>
              Shows who has voted, and reminds those who haven’t
            </Text>
            <SwitchRow testID='poll-everyone' label='Everyone in the room' value={isEveryone} onChange={setEveryone} />
            {!isEveryone && (
              <ChosenPeople
                testID='poll-person'
                userId={room.userId}
                people={people}
                value={chosen}
                onChange={setChosen}
              />
            )}
          </>
        )}
        <TimeSwitch testID='poll-closes' label='Closes' time={closesAt} onChange={setClosesAt} />
      </ScrollView>
      {/* Outside the scroll, as the time wheels take the swipes that would scroll down to it */}
      <View style={styles.footer}>
        <ErrorText message={problem} />
        <Button testID='poll-send' label='Send poll' onPress={handleSend} />
      </View>
    </Sheet>
  )
}

type EventSheetProps = {
  room: Room
  // The event to change, or none for a new one
  event: CalendarEvent | null
  visible: boolean
  onClose: () => void
}

const HOUR_MS = 60 * 60 * 1000

/**
 * An event's sheet, as on the web: its title, when it starts and maybe ends, where, and the reminders it sends, to
 * everyone in the room or to those its messages notify. A new one posts as a message with its event; its author changes
 * one here too. Give it a key per event, as its fields start from the event it opens with.
 */
export const EventSheet = ({ room, event, visible, onClose }: EventSheetProps) => {
  const theme = useTheme()
  const db = useClientDatabase()
  const [title, setTitle] = useState(event?.title ?? '')
  const [startsAt, setStartsAt] = useState(() => event?.startsAt ?? tomorrowMorning(new Date()))
  const [endsAt, setEndsAt] = useState<Date | null>(event?.endsAt ?? null)
  const [location, setLocation] = useState(event?.location ?? '')
  const [reminderMinutes, setReminderMinutes] = useState<number[]>(event?.reminderMinutes ?? DEFAULT_EVENT_REMINDERS)
  const [remindsEveryone, setRemindsEveryone] = useState(event?.remindsEveryone ?? true)
  const [problem, setProblem] = useState<string | null>(null)

  const handleClose = () => {
    setTitle(event?.title ?? '')
    setStartsAt(event?.startsAt ?? tomorrowMorning(new Date()))
    setEndsAt(event?.endsAt ?? null)
    setLocation(event?.location ?? '')
    setReminderMinutes(event?.reminderMinutes ?? DEFAULT_EVENT_REMINDERS)
    setRemindsEveryone(event?.remindsEveryone ?? true)
    setProblem(null)
    onClose()
  }

  const handleSend = () => {
    const found = eventProblemOf({ title, startsAt, endsAt }, new Date())
    if (found) {
      setProblem(found)
      return
    }
    const fields = {
      title: title.trim(),
      location: location.trim() || null,
      startsAt: startsAt.toISOString(),
      endsAt: endsAt?.toISOString() ?? null,
      reminderMinutes,
      remindsEveryone,
    }
    const writing = event
      ? updateCalendarEvent(db, event.id, fields)
      : postMessage(db, { ...room, content: '', event: fields })
    writing.catch((error: unknown) => {
      console.error('[EVENT] Could not write it', error)
    })
    handleClose()
  }

  return (
    <Sheet visible={visible} onClose={handleClose}>
      <ScrollView style={styles.footedForm} keyboardShouldPersistTaps='handled'>
        <Text style={[styles.title, { color: theme.text }]}>{event ? 'Change the event' : 'New event'}</Text>
        <TextField
          testID='event-title'
          label='What'
          placeholder='Such as Parents’ evening'
          maxLength={EVENT_TITLE_MAX_LENGTH}
          value={title}
          onChangeText={setTitle}
        />
        <TextField
          testID='event-location'
          label='Where (optional)'
          maxLength={EVENT_LOCATION_MAX_LENGTH}
          value={location}
          onChangeText={setLocation}
        />
        <View style={styles.section}>
          <Text style={[styles.label, { color: theme.textMuted }]}>Starts {formatWhen(startsAt, new Date())}</Text>
          <DateTimePicker
            value={startsAt}
            suggestions={suggestedTimes}
            onChange={(change) => {
              setStartsAt(change(startsAt))
            }}
          />
        </View>
        <View style={styles.section}>
          <SwitchRow
            testID='event-ends'
            label={endsAt ? `Ends ${formatWhen(endsAt, new Date())}` : 'Ends'}
            value={endsAt !== null}
            onChange={(isOn) => {
              setEndsAt(isOn ? new Date(startsAt.getTime() + HOUR_MS) : null)
            }}
          />
          {endsAt && (
            <DateTimePicker
              value={endsAt}
              suggestions={() => endTimesAfter(startsAt)}
              onChange={(change) => {
                setEndsAt(change(endsAt))
              }}
            />
          )}
        </View>
        <Text style={[styles.label, { color: theme.textMuted }]}>Reminders, up to {EVENT_REMINDERS_MAX}</Text>
        {EVENT_REMINDER_MINUTES.map((minutes) => {
          const isOn = reminderMinutes.includes(minutes)
          const isFull = !isOn && reminderMinutes.length >= EVENT_REMINDERS_MAX
          return (
            <Pressable
              key={minutes}
              testID={`event-reminder-${minutes}`}
              accessibilityRole='checkbox'
              accessibilityState={{ checked: isOn, disabled: isFull }}
              disabled={isFull}
              style={[styles.person, isFull && styles.disabled]}
              onPress={() => {
                setReminderMinutes((current) =>
                  isOn ? current.filter((each) => each !== minutes) : [...current, minutes].sort((a, b) => b - a),
                )
              }}
            >
              <Icon
                name={isOn ? 'checkmark-circle' : 'ellipse-outline'}
                size={22}
                color={isOn ? theme.accent : theme.textMuted}
              />
              <Text style={[styles.personName, { color: theme.text }]}>{EVENT_REMINDER_WORDS[minutes]}</Text>
            </Pressable>
          )
        })}
        <SwitchRow
          testID='event-everyone'
          label='Remind everyone'
          value={remindsEveryone}
          onChange={setRemindsEveryone}
        />
        <Text style={{ color: theme.textMuted, fontSize: 13 }}>
          {remindsEveryone
            ? 'Reminders reach everyone in the room, even those who muted it.'
            : 'Reminders follow each person’s notifications.'}
        </Text>
      </ScrollView>
      {/* Outside the scroll, as the time wheels take the swipes that would scroll down to it */}
      <View style={styles.footer}>
        <ErrorText message={problem} />
        <Button testID='event-send' label={event ? 'Save changes' : 'Send event'} onPress={handleSend} />
      </View>
    </Sheet>
  )
}

type TaskSheetProps = {
  room: Room
  // The room's people, to ask some by name
  members: RoomMemberRow[]
  // The message a task is made from, which the task's message quotes
  quoting?: { messageId: string; name: string; text: string } | null
  visible: boolean
  // Once it posts, so a composer replying to the quoted message stops replying
  onSent?: () => void
  onClose: () => void
}

/**
 * A task's sheet: what to do, whether people hand something in, when it's due, and whether it asks everyone in the
 * room or chosen people. It posts as a message with its task, together. Made from a message, or while replying to one, it
 * quotes that message.
 */
export const TaskSheet = ({ room, members, quoting = null, visible, onSent, onClose }: TaskSheetProps) => {
  const theme = useTheme()
  const db = useClientDatabase()
  const [text, setText] = useState('')
  const [needsHandIn, setNeedsHandIn] = useState(false)
  const [dueAt, setDueAt] = useState<Date | null>(null)
  const [isEveryone, setEveryone] = useState(true)
  const [chosen, setChosen] = useState<string[]>([])
  const [problem, setProblem] = useState<string | null>(null)
  const people = [...members].sort((a, b) => Number(b.user_id === room.userId) - Number(a.user_id === room.userId))

  const handleClose = () => {
    setText('')
    setNeedsHandIn(false)
    setDueAt(null)
    setEveryone(true)
    setChosen([])
    setProblem(null)
    onClose()
  }

  const handleSend = () => {
    if (!text.trim()) {
      setProblem('Say what to do.')
      return
    }
    if (dueAt && dueAt <= new Date()) {
      setProblem('Pick a due time still to come.')
      return
    }
    if (!isEveryone && chosen.length === 0) {
      setProblem('Pick who it asks.')
      return
    }
    if (!isEveryone && chosen.length > TODO_CHOSEN_PEOPLE_MAX) {
      setProblem(`Pick up to ${TODO_CHOSEN_PEOPLE_MAX} people, or ask everyone in the room.`)
      return
    }
    postMessage(db, {
      ...room,
      content: toMessageContent(text.trim(), members),
      replyToMessageId: quoting?.messageId ?? null,
      task: { chosenUserIds: isEveryone ? [] : chosen, dueAt: dueAt?.toISOString() ?? null, needsHandIn },
    }).catch((error: unknown) => {
      console.error('[TASK] Could not write it', error)
    })
    onSent?.()
    handleClose()
  }

  return (
    <Sheet visible={visible} onClose={handleClose}>
      <ScrollView style={styles.form} keyboardShouldPersistTaps='handled'>
        <Text style={[styles.title, { color: theme.text }]}>{quoting ? 'Make a task' : 'New task'}</Text>
        {quoting && (
          <View testID='task-quoting' style={[styles.quote, { borderLeftColor: theme.accent }]}>
            <Text style={[styles.quoteName, { color: theme.accent }]}>{quoting.name}</Text>
            <Text style={{ color: theme.textMuted }} numberOfLines={2}>
              {quoting.text}
            </Text>
          </View>
        )}
        <TextField testID='task-text' label='What to do' value={text} multiline onChangeText={setText} />
        <SwitchRow
          testID='task-hand-in'
          label='People hand something in'
          value={needsHandIn}
          onChange={setNeedsHandIn}
        />
        <TimeSwitch testID='task-due' label='Due' time={dueAt} onChange={setDueAt} />
        <SwitchRow testID='task-everyone' label='Everyone in the room' value={isEveryone} onChange={setEveryone} />
        {!isEveryone && (
          <ChosenPeople testID='task-person' userId={room.userId} people={people} value={chosen} onChange={setChosen} />
        )}
        <ErrorText message={problem} />
        <Button testID='task-send' label='Send task' onPress={handleSend} />
      </ScrollView>
    </Sheet>
  )
}

const styles = StyleSheet.create({
  quote: { borderLeftWidth: 3, paddingLeft: 10, marginBottom: 12, gap: 2 },
  quoteName: { fontWeight: '600' },
  form: { maxHeight: 560 },
  // A form with its send button below it, outside the scroll
  footedForm: { maxHeight: 480 },
  hint: { fontSize: 13, marginBottom: 4 },
  footer: { gap: 6, paddingTop: 8 },
  title: { fontSize: 18, fontWeight: '700', paddingVertical: 6 },
  label: { fontSize: 13, fontWeight: '600', marginTop: 8 },
  section: { gap: 6 },
  optionRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 },
  optionInput: { flex: 1, borderRadius: 10, paddingHorizontal: 12, height: 42, fontSize: 16 },
  add: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 10 },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 8 },
  switchLabel: { flex: 1, fontSize: 16 },
  person: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
  personName: { fontSize: 16 },
  disabled: { opacity: 0.4 },
})
