import { toMessageContent } from '@jalwa/client/mentionText'
import type { RoomMemberRow } from '@jalwa/client/queries/selectRoomMembers'
import postMessage from '@jalwa/client/writes/postMessage'
import useClientDatabase from '@jalwa/hooks/useClientDatabase'
import { POLL_OPTIONS_MAX, TODO_CHOSEN_PEOPLE_MAX } from '@jalwa/shared/limits'
import { useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native'

import pollProblemOf from '@jalwa/client/pollProblemOf'
import Button from '../components/Button.tsx'
import { DateTimePicker } from '../components/DateTimeSheet.tsx'
import { formatWhen, tomorrowMorning } from '@jalwa/client/dateTime'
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

/**
 * A poll's sheet: the question, up to ten answers, whether people may pick more than one, and when it closes, if ever.
 * It posts as a message with its poll, together.
 */
export const PollSheet = ({ room, visible, onClose }: { room: Room; visible: boolean; onClose: () => void }) => {
  const theme = useTheme()
  const db = useClientDatabase()
  const [question, setQuestion] = useState('')
  const [options, setOptions] = useState(['', ''])
  const [allowsMultiple, setAllowsMultiple] = useState(false)
  const [closesAt, setClosesAt] = useState<Date | null>(null)
  const [problem, setProblem] = useState<string | null>(null)

  const handleClose = () => {
    setQuestion('')
    setOptions(['', ''])
    setAllowsMultiple(false)
    setClosesAt(null)
    setProblem(null)
    onClose()
  }

  const handleSend = () => {
    const found =
      pollProblemOf(question, options) ??
      (closesAt && closesAt <= new Date() ? 'Pick a closing time still to come.' : null)
    if (found) {
      setProblem(found)
      return
    }
    postMessage(db, {
      ...room,
      content: '',
      poll: {
        question: question.trim(),
        options: options.map((option) => option.trim()).filter(Boolean),
        allowsMultiple,
        closesAt: closesAt?.toISOString() ?? null,
      },
    }).catch((error: unknown) => {
      console.error('[POLL] Could not write it', error)
    })
    handleClose()
  }

  return (
    <Sheet visible={visible} onClose={handleClose}>
      <ScrollView style={styles.form} keyboardShouldPersistTaps='handled'>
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
        <TimeSwitch testID='poll-closes' label='Closes' time={closesAt} onChange={setClosesAt} />
        <ErrorText message={problem} />
        <Button testID='poll-send' label='Send poll' onPress={handleSend} />
      </ScrollView>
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
  onClose: () => void
}

/**
 * A task's sheet: what to do, whether people hand something in, when it's due, and whether it asks everyone in the
 * room or chosen people. It posts as a message with its task, together. Made from a message, it quotes that message.
 */
export const TaskSheet = ({ room, members, quoting = null, visible, onClose }: TaskSheetProps) => {
  const theme = useTheme()
  const db = useClientDatabase()
  const [text, setText] = useState('')
  const [needsHandIn, setNeedsHandIn] = useState(false)
  const [dueAt, setDueAt] = useState<Date | null>(null)
  const [isEveryone, setEveryone] = useState(true)
  const [chosen, setChosen] = useState<string[]>([])
  const [problem, setProblem] = useState<string | null>(null)
  const others = members.filter((member) => member.user_id !== room.userId)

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
        {!isEveryone &&
          others.map((member) => {
            const isChosen = chosen.includes(member.user_id)
            return (
              <Pressable
                key={member.user_id}
                testID={`task-person-${member.name ?? ''}`}
                accessibilityRole='checkbox'
                accessibilityState={{ checked: isChosen }}
                style={styles.person}
                onPress={() => {
                  setChosen((current) =>
                    isChosen ? current.filter((personId) => personId !== member.user_id) : [...current, member.user_id],
                  )
                }}
              >
                <Icon
                  name={isChosen ? 'checkmark-circle' : 'ellipse-outline'}
                  size={22}
                  color={isChosen ? theme.accent : theme.textMuted}
                />
                <Text style={[styles.personName, { color: theme.text }]}>{member.name ?? 'Someone'}</Text>
              </Pressable>
            )
          })}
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
})
