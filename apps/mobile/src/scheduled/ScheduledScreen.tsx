import { toEditableText, toMessageContent } from '@jalwa/client/mentionText'
import type { ScheduledMessageRow } from '@jalwa/client/queries/selectScheduledMessages'
import deleteScheduledMessage from '@jalwa/client/writes/deleteScheduledMessage'
import updateScheduledMessage from '@jalwa/client/writes/updateScheduledMessage'
import useClientDatabase from '@jalwa/hooks/useClientDatabase'
import usePeopleNames from '@jalwa/hooks/usePeopleNames'
import useRoomAndMembers from '@jalwa/hooks/useRoomAndMembers'
import useScheduledMessages from '@jalwa/hooks/useScheduledMessages'
import { stripFormatting } from '@jalwa/shared/formatting'
import { LegendList } from '@legendapp/list/react-native'
import { useState } from 'react'
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import Button from '../components/Button.tsx'
import DateTimeSheet from '../components/DateTimeSheet.tsx'
import { formatWhen } from '../components/dateTime.ts'
import Icon from '../components/Icon.tsx'
import Sheet, { afterSheetCloses } from '../components/Sheet.tsx'
import SheetAction from '../components/SheetAction.tsx'
import TextField from '../components/TextField.tsx'
import useTheme from '../theme/useTheme.ts'
import { useWorkspace } from '../workspace/WorkspaceContext.tsx'

/**
 * The person's messages waiting to be sent, the soonest first, in every room. Each can have its time or text changed,
 * be sent now, or be cancelled. The server posts each when it is due, so they go even with the phone off.
 */
const ScheduledScreen = ({ onBack }: { onBack: () => void }) => {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const db = useClientDatabase()
  const { workspace } = useWorkspace()
  const { nameOf } = usePeopleNames(workspace.id)
  const { scheduled, isLoading } = useScheduledMessages()
  const [chosen, setChosen] = useState<ScheduledMessageRow | null>(null)
  const [step, setStep] = useState<'actions' | 'time' | 'text' | null>(null)
  const [text, setText] = useState('')
  const { members } = useRoomAndMembers({ roomId: chosen?.room_id ?? '', organisationId: workspace.organisationId })
  const nameOfMember = (userId: string) => members.find((member) => member.user_id === userId)?.name ?? 'Someone'

  const close = () => {
    setStep(null)
  }

  const update = (message: ScheduledMessageRow, change: { content?: string; sendAt?: string }) => {
    updateScheduledMessage(db, message.id, change).catch((error: unknown) => {
      console.error('[SCHEDULED] Could not change the message', error)
    })
  }

  // Each step is its own sheet, which iOS shows only once the one before has gone
  const goTo = (next: 'time' | 'text') => {
    close()
    afterSheetCloses(() => {
      setStep(next)
    })
  }

  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <View style={[styles.header, { paddingTop: insets.top + 4, borderBottomColor: theme.line }]}>
        <Pressable
          testID='scheduled-back'
          accessibilityRole='button'
          accessibilityLabel='Back'
          hitSlop={8}
          onPress={onBack}
        >
          <Icon name='chevron-back' size={28} color={theme.accent} />
        </Pressable>
        <Text style={[styles.title, { color: theme.text }]} accessibilityRole='header'>
          Scheduled messages
        </Text>
      </View>
      {!isLoading && scheduled.length === 0 ? (
        <View style={styles.empty}>
          <Icon name='time-outline' size={44} color={theme.textMuted} />
          <Text style={[styles.emptyText, { color: theme.textMuted }]}>
            Nothing waiting to send. Hold the send button in a room to send a message later.
          </Text>
        </View>
      ) : (
        <LegendList
          data={scheduled}
          keyExtractor={(message) => message.id}
          estimatedItemSize={72}
          recycleItems={false}
          contentContainerStyle={{ paddingBottom: insets.bottom }}
          renderItem={({ item }) => (
            <Pressable
              testID={`scheduled-${stripFormatting(toEditableText(item.content, nameOf))}`}
              accessibilityRole='button'
              accessibilityHint='Change, send now or cancel'
              style={({ pressed }) => [
                styles.row,
                { borderBottomColor: theme.line },
                pressed && { backgroundColor: theme.pressed },
              ]}
              onPress={() => {
                setChosen(item)
                setStep('actions')
              }}
            >
              <Text style={[styles.when, { color: theme.accent }]}>
                {formatWhen(new Date(item.send_at), new Date())} · {item.room_name ?? 'A room no longer on this phone'}
              </Text>
              <Text style={{ color: theme.text }} numberOfLines={3}>
                {stripFormatting(toEditableText(item.content, nameOf))}
              </Text>
            </Pressable>
          )}
        />
      )}

      <Sheet visible={step === 'actions'} onClose={close}>
        <SheetAction
          testID='scheduled-send-now'
          icon='send'
          label='Send now'
          onPress={() => {
            if (chosen) update(chosen, { sendAt: new Date().toISOString() })
            close()
          }}
        />
        <SheetAction
          testID='scheduled-change-time'
          icon='time-outline'
          label='Change the time'
          onPress={() => {
            goTo('time')
          }}
        />
        {/* Only with the room's people on hand, or names written as text would lose their mentions */}
        {chosen?.room_name && members.length > 0 && (
          <SheetAction
            testID='scheduled-change-text'
            icon='create-outline'
            label='Change the message'
            onPress={() => {
              setText(toEditableText(chosen.content, nameOfMember))
              goTo('text')
            }}
          />
        )}
        <SheetAction
          testID='scheduled-cancel'
          icon='trash-outline'
          label="Don't send it"
          destructive
          onPress={() => {
            close()
            afterSheetCloses(() => {
              Alert.alert('Cancel this message?', "It won't be sent.", [
                { text: 'Keep it', style: 'cancel' },
                {
                  text: "Don't send",
                  style: 'destructive',
                  onPress: () => {
                    if (!chosen) return
                    deleteScheduledMessage(db, chosen.id).catch((error: unknown) => {
                      console.error('[SCHEDULED] Could not cancel the message', error)
                    })
                  },
                },
              ])
            })
          }}
        />
      </Sheet>

      <DateTimeSheet
        visible={step === 'time'}
        title='Change the time'
        verb='Send'
        initial={chosen ? new Date(chosen.send_at) : undefined}
        onPick={(time) => {
          if (chosen) update(chosen, { sendAt: time.toISOString() })
          close()
        }}
        onClose={close}
      />

      <Sheet visible={step === 'text'} onClose={close}>
        <TextField testID='scheduled-text' label='Message' value={text} multiline onChangeText={setText} />
        <Button
          testID='scheduled-save-text'
          label='Save'
          disabled={!text.trim()}
          onPress={() => {
            // "@Name" of someone in the message's room becomes a mention again
            if (chosen) update(chosen, { content: toMessageContent(text.trim(), members) })
            close()
          }}
        />
      </Sheet>
    </View>
  )
}

export default ScheduledScreen

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  title: { fontSize: 20, fontWeight: '700' },
  row: { paddingHorizontal: 16, paddingVertical: 12, gap: 4, borderBottomWidth: StyleSheet.hairlineWidth },
  when: { fontSize: 13, fontWeight: '600' },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 32 },
  emptyText: { fontSize: 16, textAlign: 'center' },
})
