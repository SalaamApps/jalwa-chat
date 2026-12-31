import continueListOf from '@jalwa/client/continueListOf'
import { toEditableText, toMessageContent } from '@jalwa/client/mentionText'
import type { RoomMemberRow } from '@jalwa/client/queries/selectRoomMembers'
import editMessage from '@jalwa/client/writes/editMessage'
import postMessage from '@jalwa/client/writes/postMessage'
import scheduleMessage from '@jalwa/client/writes/scheduleMessage'
import saveDraft from '@jalwa/client/writes/saveDraft'
import useClientDatabase from '@jalwa/hooks/useClientDatabase'
import useDraft from '@jalwa/hooks/useDraft'
import useTagSuggestions from '@jalwa/hooks/useTagSuggestions'
import { type ComponentRef, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'

import { useRouter } from 'expo-router'

import { hashtagQueryOf, insertHashtag } from '@jalwa/client/hashtagQuery'
import { insertMention, mentionablePeopleOf, mentionQueryOf, pickedMentionsOf } from '@jalwa/client/mentionQuery'
import { draftKeyOf, type FilesDraft, filesDraftOf, pickedLabelOf, voiceDraftOf } from './composerDraft.ts'
import Avatar from '../components/Avatar.tsx'
import EmojiPicker from '../components/EmojiPicker.tsx'
import Sheet, { afterSheetCloses } from '../components/Sheet.tsx'
import DateTimeSheet from '../components/DateTimeSheet.tsx'
import Icon from '../components/Icon.tsx'
import { clearShare, usePendingShare } from '../share/pendingShare.ts'
import { withSharedText } from '../share/sharedContent.ts'
import useTheme from '../theme/useTheme.ts'
import type { Recording } from '../voice/useVoiceRecorder.ts'
import VoiceDraftStrip from '../voice/VoiceDraftStrip.tsx'
import { MicButton, RecordingStrip, useVoiceRecording } from '../voice/VoiceRecording.tsx'
import { useSendTyping } from '../typing/TypingContext.tsx'

export type Quote = { messageId: string; authorName: string; authorColor: string; text: string }

// The person's own message being edited: its stored text, and the version the edit changes
export type Editing = { messageId: string; content: string; editBaseAt: string | null }

type Props = {
  roomId: string
  workspaceId: string
  userId: string
  // Whom it can mention: the room's members, and in a support conversation the workspace's admins
  members: Pick<RoomMemberRow, 'user_id' | 'name' | 'title'>[]
  // Whether the person may post here; in a broadcast room only admins do
  canPost: boolean
  // Whether @all and @important are offered, which only admins may use
  canMentionAll: boolean
  quote: Quote | null
  onClearQuote: () => void
  onRestoreQuote: (quote: Quote) => void
  editing: Editing | null
  onDoneEditing: () => void
  // Writing in a thread: its first message, and whose private task thread it is, if one
  thread?: { rootId: string; userId: string | null }
  // Opens the attach sheet, for photos, files, a poll or a task; none where the person can't post
  onAttach?: () => void
  // Opens the camera straight away
  onCamera?: () => void
  // Sends a recorded voice note; none where the person can't send files
  onSendVoice?: (recording: Recording) => Promise<void>
  // Opens the send screen again with photos and files kept in the draft
  onOpenFiles?: (draft: FilesDraft) => void
}

const sendNothing = () => Promise.resolve()

// Saving the draft waits for a pause in typing
const DRAFT_SAVE_MS = 400
const SUGGESTIONS_MAX = 6

/**
 * The bar at the bottom of a room: the message field and Send. Typing @ offers the room's people, and # the tags used
 * in the workspace. The quoted message
 * shows above the field. What is written is kept as a draft on the phone until sent.
 */
const Composer = (props: Props) => {
  const { roomId, workspaceId, userId, members, quote, onClearQuote, thread } = props
  const draftKey = draftKeyOf(roomId, { threadId: thread?.rootId, threadUserId: thread?.userId })
  const theme = useTheme()
  const db = useClientDatabase()
  const draft = useDraft(draftKey)
  const sendTyping = useSendTyping()
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null)
  const [text, setText] = useState('')
  const [cursor, setCursor] = useState(0)
  // Set only to move the cursor, as after inserting a mention; the field keeps it the rest of the time, or it jumps
  const [movedCursor, setMovedCursor] = useState<number | null>(null)
  const [isPickingEmoji, setPickingEmoji] = useState(false)
  const recordingTarget = useMemo(() => ({ draftKey, roomId, workspaceId }), [draftKey, roomId, workspaceId])
  const voice = useVoiceRecording(recordingTarget, props.onSendVoice ?? sendNothing)
  const { isRecording } = voice
  // A voice note, and photos and files, waiting in the draft
  const voiceDraft = voiceDraftOf(draft?.voice ?? null)
  const filesDraft = filesDraftOf(draft?.files ?? null)
  // Not while its note is still being sent or kept, so the file is never worked on twice
  const showsVoiceDraft = voiceDraft !== null && Boolean(props.onSendVoice) && !props.editing && !voice.isHere
  const [hasLoadedDraft, setLoadedDraft] = useState(false)
  const [isScheduling, setScheduling] = useState(false)
  const router = useRouter()
  // Who each name picked from the suggestions means, for names two people share
  const picked = useRef(new Map<string, string>())
  // The tag being typed after a #, and the tags used in the workspace that start with it
  const tagStart = hashtagQueryOf(text, cursor)
  const tagSuggestions = useTagSuggestions(workspaceId, tagStart).slice(0, SUGGESTIONS_MAX)
  // The text last saved as the draft, and the latest text, so leaving the room saves what is left
  const savedText = useRef<string | null>(null)
  const latestText = useRef(text)
  latestText.current = text

  // The draft fills the field once, when it is first read, unless something was typed while it was being read
  if (!hasLoadedDraft && draft !== null) {
    setLoadedDraft(true)
    savedText.current = draft.content
    if (!text) {
      setText(draft.content)
      setCursor(draft.content.length)
    }
  }

  const moveCursor = (position: number) => {
    setCursor(position)
    setMovedCursor(position)
  }

  // Text shared from another app alone goes after what's written here, once the draft is in; a thread never takes it
  const share = usePendingShare(userId, thread ? '' : roomId)
  useEffect(() => {
    if (!hasLoadedDraft || !share || share.files.length > 0) return
    clearShare()
    const next = withSharedText(latestText.current, share.text)
    setText(next)
    moveCursor(next.length)
  }, [hasLoadedDraft, share])

  // Editing sets aside what was being written, and puts it back after
  const setAside = useRef<string | null>(null)
  const { editing, onDoneEditing } = props
  useEffect(() => {
    if (!editing) {
      // Editing ended from outside, such as by choosing Reply: what was being written comes back
      if (setAside.current !== null) {
        setText(setAside.current)
        setAside.current = null
        picked.current.clear()
      }
      return
    }
    const nameById = new Map(members.map((member) => [member.user_id, member.name ?? '']))
    // The people the message mentions keep being the ones meant, even where two share a name
    for (const [name, personId] of pickedMentionsOf(editing.content, members)) picked.current.set(name, personId)
    const editable = toEditableText(editing.content, (personId) => nameById.get(personId) ?? 'Someone')
    // Editing another message while editing keeps what was set aside the first time
    setAside.current ??= latestText.current
    setText(editable)
    moveCursor(editable.length)
    inputRef.current?.focus()
  }, [editing?.messageId])

  const stopEditing = () => {
    setText(setAside.current ?? '')
    setAside.current = null
    picked.current.clear()
    onDoneEditing()
  }

  useEffect(() => {
    if (quote) inputRef.current?.focus()
  }, [quote])

  const keepDraft = useCallback(
    (content: string) => {
      if (savedText.current === null || content === savedText.current) return
      savedText.current = content
      saveDraft(db, { roomId: draftKey, content }).catch((error: unknown) => {
        console.warn('[COMPOSER] Could not keep the draft', error)
      })
    },
    [db, draftKey],
  )

  useEffect(() => {
    // An edit's text is the message's, never the draft
    if (editing) return
    const timer = setTimeout(() => {
      keepDraft(text)
    }, DRAFT_SAVE_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [text, keepDraft, editing])

  // Leaving the room, or another room opening in its place, keeps what was typed since the last save
  useEffect(
    () => () => {
      keepDraft(setAside.current ?? latestText.current)
    },
    [keepDraft],
  )

  if (!props.canPost) {
    return (
      <View style={[styles.closed, { borderTopColor: theme.line, backgroundColor: theme.background }]}>
        <Icon name='megaphone-outline' size={16} color={theme.textMuted} />
        <Text style={[styles.closedText, { color: theme.textMuted }]}>Only admins can post here.</Text>
      </View>
    )
  }

  const query = mentionQueryOf(text, cursor)
  const people = [
    ...(props.canMentionAll
      ? [
          { key: 'all', name: 'all', label: '@all', detail: 'Everyone in the room' },
          { key: 'important', name: 'important', label: '@important', detail: 'Everyone, with reminders' },
        ]
      : []),
    ...members
      .filter((member) => member.user_id !== userId && member.name)
      .map((member) => ({
        key: member.user_id,
        name: member.name ?? '',
        label: member.name ?? '',
        detail: member.title,
      })),
  ]
  const suggestions =
    query === null
      ? []
      : people
          .filter((person) =>
            person.name
              .toLowerCase()
              .split(/\s+/)
              .some((word) => word.startsWith(query.toLowerCase())),
          )
          .slice(0, SUGGESTIONS_MAX)

  // An emoji goes in where the cursor is, and the keyboard comes back to carry on writing
  const handlePickEmoji = (emoji: string) => {
    setPickingEmoji(false)
    setText(text.slice(0, cursor) + emoji + text.slice(cursor))
    moveCursor(cursor + emoji.length)
    afterSheetCloses(() => {
      inputRef.current?.focus()
    })
  }

  const handleChange = (next: string) => {
    // The cursor is still where the new line went in, as the selection changes after the text
    const continued = continueListOf(text, next, cursor)
    setText(continued?.text ?? next)
    if (continued) moveCursor(continued.cursor)
    // Nobody sees typing in a task's private thread
    if (next.trim() && !thread?.userId) sendTyping(roomId)
  }

  // A task's private thread has no scheduled messages
  const canSchedule = !editing && Boolean(text.trim()) && !thread?.userId

  const handleSchedule = (sendAt: Date) => {
    const content = toMessageContent(text.trim(), mentionablePeopleOf(members, picked.current))
    setScheduling(false)
    if (!content) return
    const sentText = text
    const sentQuote = quote
    setText('')
    setCursor(0)
    picked.current.clear()
    onClearQuote()
    // The server posts it when it is due; until then it waits on the phone and in the Scheduled list
    scheduleMessage(db, {
      roomId,
      workspaceId,
      userId,
      content,
      replyToMessageId: quote?.messageId ?? null,
      threadId: thread?.rootId ?? null,
      sendAt: sendAt.toISOString(),
    })
      .then(() => {
        keepDraft('')
      })
      .catch((error: unknown) => {
        // As with sending, the text comes back unless something new was typed since
        console.error('[COMPOSER] Could not schedule the message', error)
        if (latestText.current) return
        setText(sentText)
        if (sentQuote) props.onRestoreQuote(sentQuote)
      })
  }

  const handleSend = () => {
    const content = toMessageContent(text.trim(), mentionablePeopleOf(members, picked.current))
    if (!content) return
    if (editing) {
      // The version it changes goes with it, so an edit made elsewhere since is refused rather than lost
      editMessage(db, { messageId: editing.messageId, content, editBaseAt: editing.editBaseAt }).catch(
        (error: unknown) => {
          console.error('[COMPOSER] Could not edit the message', error)
        },
      )
      picked.current.clear()
      stopEditing()
      return
    }
    const sentText = text
    const sentQuote = quote
    setText('')
    setCursor(0)
    picked.current.clear()
    onClearQuote()
    postMessage(db, {
      roomId,
      workspaceId,
      userId,
      content,
      replyToMessageId: quote?.messageId ?? null,
      threadId: thread?.rootId ?? null,
      threadUserId: thread?.userId ?? null,
    })
      .then(() => {
        keepDraft('')
      })
      .catch((error: unknown) => {
        // A failed write on the phone puts the text back, unless something new was typed since
        console.error('[COMPOSER] Could not write the message', error)
        if (latestText.current) return
        setText(sentText)
        if (sentQuote) props.onRestoreQuote(sentQuote)
      })
  }

  return (
    <View style={[styles.bar, { borderTopColor: theme.line, backgroundColor: theme.background }]}>
      {(suggestions.length > 0 || tagSuggestions.length > 0) && (
        <ScrollView style={styles.suggestions} keyboardShouldPersistTaps='always'>
          {suggestions.map((person) => (
            <Pressable
              key={person.key}
              testID={`mention-${person.label}`}
              accessibilityRole='button'
              style={({ pressed }) => [styles.suggestion, pressed && { backgroundColor: theme.pressed }]}
              onPress={() => {
                picked.current.set(person.name, person.key)
                const inserted = insertMention(text, cursor, person.name)
                setText(inserted.text)
                moveCursor(inserted.cursor)
              }}
            >
              <Avatar name={person.name} size={30} />
              <Text style={[styles.suggestionName, { color: theme.text }]}>{person.label}</Text>
              {person.detail && (
                <Text style={[styles.suggestionDetail, { color: theme.textMuted }]} numberOfLines={1}>
                  {person.detail}
                </Text>
              )}
            </Pressable>
          ))}
          {tagSuggestions.map((tag) => (
            <Pressable
              key={tag}
              testID={`hashtag-${tag}`}
              accessibilityRole='button'
              accessibilityLabel={`Tag ${tag}`}
              style={({ pressed }) => [styles.suggestion, pressed && { backgroundColor: theme.pressed }]}
              onPress={() => {
                const inserted = insertHashtag(text, cursor, tag)
                setText(inserted.text)
                moveCursor(inserted.cursor)
              }}
            >
              <View
                style={[styles.tagMark, { backgroundColor: theme.surface }]}
                importantForAccessibility='no-hide-descendants'
                accessibilityElementsHidden
              >
                <Text style={[styles.tagMarkText, { color: theme.textMuted }]}>#</Text>
              </View>
              <Text style={[styles.suggestionName, { color: theme.text }]}>#{tag}</Text>
            </Pressable>
          ))}
        </ScrollView>
      )}
      {editing && (
        <View style={[styles.quote, { borderLeftColor: theme.accent, backgroundColor: theme.surface }]}>
          <View style={styles.quoteText}>
            <Text style={[styles.quoteName, { color: theme.accent }]}>Editing your message</Text>
          </View>
          <Pressable
            testID='composer-edit-cancel'
            accessibilityRole='button'
            accessibilityLabel='Stop editing'
            hitSlop={10}
            onPress={stopEditing}
          >
            <Icon name='close' size={18} color={theme.textMuted} />
          </Pressable>
        </View>
      )}
      {!editing && quote && (
        <View style={[styles.quote, { borderLeftColor: quote.authorColor, backgroundColor: theme.surface }]}>
          <View style={styles.quoteText}>
            <Text style={[styles.quoteName, { color: quote.authorColor }]}>{quote.authorName}</Text>
            <Text style={{ color: theme.textMuted }} numberOfLines={1}>
              {quote.text}
            </Text>
          </View>
          <Pressable
            testID='composer-quote-clear'
            accessibilityRole='button'
            accessibilityLabel='Stop quoting'
            hitSlop={10}
            onPress={onClearQuote}
          >
            <Icon name='close' size={18} color={theme.textMuted} />
          </Pressable>
        </View>
      )}
      {filesDraft && props.onOpenFiles && !editing && (
        <Pressable
          testID='composer-files-draft'
          accessibilityRole='button'
          accessibilityHint='Opens them to send'
          style={[styles.quote, { borderLeftColor: theme.accent, backgroundColor: theme.surface }]}
          onPress={() => {
            props.onOpenFiles?.(filesDraft)
          }}
        >
          <Icon name='attach' size={18} color={theme.accent} />
          <Text style={[styles.quoteText, { color: theme.text }]} numberOfLines={1}>
            {pickedLabelOf(filesDraft.files)} waiting to send
          </Text>
          <Icon name='chevron-forward' size={16} color={theme.textMuted} />
        </Pressable>
      )}
      <View style={styles.row}>
        {/* A voice note waiting in the draft takes the field's place, with its own Send */}
        {showsVoiceDraft && props.onSendVoice && (
          <VoiceDraftStrip userId={userId} draftKey={draftKey} draft={voiceDraft} onSend={props.onSendVoice} />
        )}
        {!showsVoiceDraft && isRecording && <RecordingStrip voice={voice} />}
        {!showsVoiceDraft && !isRecording && (
          <>
            <View style={[styles.field, { backgroundColor: theme.surface }]}>
              <TextInput
                ref={inputRef}
                testID='composer-input'
                style={[styles.input, { color: theme.text }]}
                placeholder='Message'
                placeholderTextColor={theme.textMuted}
                multiline
                value={text}
                selection={movedCursor === null ? undefined : { start: movedCursor, end: movedCursor }}
                onChangeText={handleChange}
                onSelectionChange={({ nativeEvent }) => {
                  setCursor(nativeEvent.selection.end)
                  setMovedCursor(null)
                }}
              />
              <Pressable
                testID='composer-emoji'
                accessibilityRole='button'
                accessibilityLabel='Emoji'
                hitSlop={6}
                style={styles.emojiButton}
                onPress={() => {
                  setPickingEmoji(true)
                }}
              >
                <Icon name='happy-outline' size={24} color={theme.textMuted} />
              </Pressable>
            </View>
            {props.onAttach && !editing && (
              <Pressable
                testID='composer-attach'
                accessibilityRole='button'
                accessibilityLabel='Attach a photo, file, poll or task'
                hitSlop={6}
                style={styles.attach}
                onPress={props.onAttach}
              >
                <Icon name='attach' size={26} color={theme.accent} />
              </Pressable>
            )}
            {/* The camera gives way to Send once there's text, as in WhatsApp */}
            {props.onCamera && !editing && !text.trim() && (
              <Pressable
                testID='composer-camera'
                accessibilityRole='button'
                accessibilityLabel='Camera'
                hitSlop={6}
                style={styles.attach}
                onPress={props.onCamera}
              >
                <Icon name='camera-outline' size={26} color={theme.accent} />
              </Pressable>
            )}
          </>
        )}
        {/* The microphone takes Send's place while there's nothing to send, as in WhatsApp */}
        {!showsVoiceDraft && props.onSendVoice && !editing && (isRecording || !text.trim()) && (
          <MicButton voice={voice} />
        )}
        {!showsVoiceDraft && !(props.onSendVoice && !editing && (isRecording || !text.trim())) && (
          <Pressable
            testID='composer-send'
            accessibilityRole='button'
            accessibilityLabel={editing ? 'Save the change' : 'Send'}
            accessibilityHint={canSchedule ? 'Hold to send later' : undefined}
            accessibilityActions={canSchedule ? [{ name: 'schedule', label: 'Send later' }] : []}
            onAccessibilityAction={({ nativeEvent }) => {
              if (nativeEvent.actionName === 'schedule') setScheduling(true)
            }}
            delayLongPress={400}
            onLongPress={
              !canSchedule
                ? undefined
                : () => {
                    setScheduling(true)
                  }
            }
            disabled={!text.trim()}
            style={[styles.send, { backgroundColor: text.trim() ? theme.accent : theme.surface }]}
            onPress={handleSend}
          >
            <Icon
              name={editing ? 'checkmark' : 'arrow-up'}
              size={20}
              color={text.trim() ? theme.onAccent : theme.textMuted}
            />
          </Pressable>
        )}
      </View>
      <Sheet
        visible={isPickingEmoji}
        onClose={() => {
          setPickingEmoji(false)
        }}
      >
        <EmojiPicker height={360} onPick={handlePickEmoji} />
      </Sheet>
      <DateTimeSheet
        visible={isScheduling}
        title='Schedule message'
        verb='Send'
        onPick={handleSchedule}
        onClose={() => {
          setScheduling(false)
        }}
        footer={
          <Pressable
            testID='composer-see-scheduled'
            accessibilityRole='link'
            style={styles.scheduledLink}
            onPress={() => {
              setScheduling(false)
              afterSheetCloses(() => {
                router.push('/scheduled')
              })
            }}
          >
            <Text style={{ color: theme.accent, fontWeight: '600' }}>See scheduled messages</Text>
          </Pressable>
        }
      />
    </View>
  )
}

export default Composer

const styles = StyleSheet.create({
  bar: { borderTopWidth: StyleSheet.hairlineWidth, paddingHorizontal: 10, paddingVertical: 8, gap: 8 },
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  field: { flex: 1, flexDirection: 'row', alignItems: 'flex-end', borderRadius: 19 },
  emojiButton: { height: 38, justifyContent: 'center', paddingRight: 10 },
  input: {
    flex: 1,
    minHeight: 38,
    maxHeight: 140,
    paddingLeft: 14,
    paddingRight: 4,
    paddingTop: 9,
    paddingBottom: 9,
    fontSize: 16,
  },
  attach: { height: 38, justifyContent: 'center' },
  send: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  quote: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderLeftWidth: 3,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  quoteText: { flex: 1, minWidth: 0 },
  quoteName: { fontWeight: '600', fontSize: 13 },
  suggestions: { maxHeight: 220 },
  suggestion: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 6,
    paddingVertical: 6,
    borderRadius: 8,
  },
  suggestionName: { fontSize: 15, fontWeight: '500' },
  suggestionDetail: { fontSize: 13, flexShrink: 1 },
  tagMark: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  tagMarkText: { fontSize: 16, fontWeight: '600' },
  scheduledLink: { alignItems: 'center', paddingVertical: 6 },
  closed: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    padding: 14,
  },
  closedText: { fontSize: 14 },
})
