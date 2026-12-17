import type { MessageRow } from '@jalwa/client/queries/selectRoomMessages'
import { toEditableText } from '@jalwa/client/mentionText'
import { formattedPiecesOf, stripFormatting } from '@jalwa/shared/formatting'
import { MENTION_IMPORTANT } from '@jalwa/shared/mentions'
import { AttachmentKind } from '@jalwa/shared/messages'
import { type ReactNode, useState } from 'react'
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native'
import { GestureDetector, useTapGesture } from 'react-native-gesture-handler'
import { scheduleOnRN } from 'react-native-worklets'

import MessageText from './MessageText.tsx'
import type { PhoneNumber } from './PhoneSheet.tsx'
import type { Tick } from '@jalwa/client/tickOf'
import { timeOf } from '@jalwa/client/timelineOf'
import { formatDuration } from '@jalwa/client/fileSizes'
import Avatar from '../components/Avatar.tsx'
import Icon, { type IconName } from '../components/Icon.tsx'
import LabelChips, { type ChipLabel } from '../rooms/LabelChips.tsx'
import useTheme from '../theme/useTheme.ts'

type Attachment = { id: string; kind: string | null; name: string | null; duration_ms: number | null }

export type BubbleProps = {
  message: MessageRow
  isMine: boolean
  isFirstInRun: boolean
  isLastInRun: boolean
  author: { name: string; color: string; labels: ChipLabel[] }
  repliedTo: { authorName: string; authorColor: string; text: string } | null
  forwardedFrom: string | null
  // What its line says once deleted, naming who deleted it when that wasn't its author
  deletedLine: string
  attachments: Attachment[]
  pollQuestion: string | null
  hasTask: boolean
  // Such as "Parents’ evening, Thu 7 Jan, 18:00", which its card shows
  eventLine: string | null
  reactions: { emoji: string; count: number; isMine: boolean }[]
  threadReplies: number
  tick: Tick | null
  isAuthorHidden: boolean
  isHighlighted: boolean
  // A voice note replying to the person that they haven't played
  isUnheard?: boolean
  canReact: boolean
  nameOf: (userId: string) => string
  // Searches the room for a tag tapped in the message, such as #volcano
  onHashtag?: (tag: string) => void
  onPhone?: (number: PhoneNumber) => void
  onPressQuote: () => void
  onReact: (emoji: string) => void
  onShowReactions: () => void
  // The author's details, from their name or avatar; none for my own messages
  onOpenAuthor?: () => void
  // The focus view, for screen readers, which can't hold a message
  onOpenActions?: () => void
  // Opens the thread from its reply count; none inside a thread
  onOpenThread?: () => void
  // The poll or task the message carries, drawn under its text
  card?: ReactNode
  // Its photos, videos and files, drawn above its text, with screen readers opening them from the message's actions
  media?: ReactNode
  mediaActions?: { name: string; label: string; run: () => void }[]
}

// The importance colour, so readers see a reminder follows an @important message
const IMPORTANT = '#d97706'

// How each file is read out in the message's label
const attachmentLine = (attachment: Attachment): { icon: IconName; text: string } => {
  if (attachment.kind === AttachmentKind.image) return { icon: 'image-outline', text: 'Photo' }
  if (attachment.kind === AttachmentKind.video) return { icon: 'videocam', text: 'Video' }
  if (attachment.kind === AttachmentKind.audio) {
    return { icon: 'mic', text: `Voice note · ${formatDuration(attachment.duration_ms ?? 0)}` }
  }
  return { icon: 'document', text: `File: ${attachment.name ?? 'untitled'}` }
}

const TickIcon = ({ tick, color, readColor }: { tick: Tick; color: string; readColor: string }) => {
  if (tick === 'pending') return <Icon name='time-outline' size={13} color={color} />
  if (tick === 'sent') return <Icon name='checkmark' size={14} color={color} />
  // iPhone has no double tick, so read fills the circle; Android's done_all takes the colour. Delivered is faint until
  // someone reads it
  return (
    <View style={tick === 'delivered' && styles.faintTick}>
      <Icon
        name={tick === 'read' ? 'checkmark-done-filled' : 'checkmark-done'}
        size={15}
        color={tick === 'read' ? readColor : color}
      />
    </View>
  )
}

const TICK_WORDS: Record<Tick, string> = {
  pending: 'Sending',
  sent: 'Sent',
  delivered: 'Delivered to everyone',
  seen: 'Seen',
  read: 'Read by everyone',
}

/**
 * One message as a bubble: the author's name and labels over the first of their run, their avatar beside the last,
 * and under the text its reactions and reply count. Yours are on the right, in the accent colour, with ticks.
 */
const MessageBubble = (props: BubbleProps) => {
  const { message, isMine, isFirstInRun, isLastInRun, author, repliedTo, forwardedFrom, attachments } = props
  const theme = useTheme()
  const [isRevealed, setRevealed] = useState(false)

  // One's own message is the accent colour once the server has it. Until then it's grey with a dashed edge, so it's
  // never taken for sent, and its text stays as readable as any other
  const isAccent = isMine && props.tick !== 'pending'
  const textColor = isAccent ? theme.onAccent : theme.text
  const mutedColor = isAccent ? `${theme.onAccent}b3` : theme.textMuted
  const isDeleted = Boolean(message.deleted_at)
  const isImportant = !isDeleted && message.content.includes(MENTION_IMPORTANT)
  // The first link, which screen readers open from the bubble's actions, as its text is one element with the rest
  const pieces = isDeleted ? [] : formattedPiecesOf(message.content)
  const link = pieces.find((piece) => piece.link)?.text
  // Each tag once, so screen readers can search for it as others tap it
  const hashtags = props.onHashtag
    ? [...new Set(pieces.flatMap((piece) => (piece.hashtag ? [piece.hashtag] : [])))]
    : []
  const phones = props.onPhone ? pieces.flatMap(({ text, phone }) => (phone ? [{ text, phone }] : [])) : []
  let kindText = props.hasTask ? ', Task' : ''
  if (props.pollQuestion !== null) kindText = `, Poll: ${props.pollQuestion}`
  if (props.eventLine !== null) kindText = `, Event: ${props.eventLine}`
  const time = timeOf(message).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })

  if (props.isAuthorHidden && !isRevealed) {
    return (
      <Pressable
        accessibilityRole='button'
        accessibilityLabel='A message from someone you hid. Show it'
        style={[styles.hidden, isFirstInRun && styles.runStart]}
        onPress={() => {
          setRevealed(true)
        }}
      >
        <Text style={[styles.hiddenText, { color: theme.textMuted }]}>
          Hidden person · <Text style={{ color: theme.accent }}>Show</Text>
        </Text>
      </Pressable>
    )
  }

  const content = isDeleted ? (
    <Text style={[styles.deleted, { color: mutedColor }]}>{props.deletedLine}</Text>
  ) : (
    <View style={styles.content}>
      {isImportant && (
        <View style={styles.importantLabel}>
          <Icon name='alarm-outline' size={13} color={isAccent ? textColor : IMPORTANT} />
          <Text style={[styles.importantText, { color: isAccent ? textColor : IMPORTANT }]}>Important</Text>
        </View>
      )}
      {forwardedFrom && <Text style={[styles.forwarded, { color: mutedColor }]}>Forwarded from {forwardedFrom}</Text>}
      {props.media}
      {repliedTo && (
        <Pressable
          accessibilityRole='button'
          accessibilityLabel={`Go to ${repliedTo.authorName}'s message`}
          onPress={props.onPressQuote}
          style={[
            styles.quote,
            {
              borderLeftColor: isAccent ? theme.onAccent : repliedTo.authorColor,
              backgroundColor: isAccent ? '#ffffff22' : `${theme.textMuted}1a`,
            },
          ]}
        >
          <Text style={[styles.quoteName, { color: isAccent ? theme.onAccent : repliedTo.authorColor }]}>
            {repliedTo.authorName}
          </Text>
          <Text style={{ color: mutedColor }} numberOfLines={2}>
            {repliedTo.text}
          </Text>
        </Pressable>
      )}
      {props.pollQuestion !== null && (
        <View style={styles.poll}>
          <View style={styles.attachment}>
            <Icon name='stats-chart' size={16} color={isAccent ? textColor : theme.accent} />
            <Text style={[styles.pollKind, { color: isAccent ? textColor : theme.accent }]}>Poll</Text>
          </View>
          <Text style={[styles.pollQuestion, { color: textColor }]}>{props.pollQuestion}</Text>
        </View>
      )}
      {message.content !== '' && (
        <MessageText
          content={message.content}
          color={textColor}
          mentionColor={isAccent ? theme.onAccent : theme.accent}
          nameOf={props.nameOf}
          onHashtag={props.onHashtag}
          onPhone={props.onPhone}
        />
      )}
    </View>
  )

  return (
    <View style={[styles.row, isMine ? styles.end : styles.start, isFirstInRun && styles.runStart]}>
      {!isMine && (
        <View style={styles.avatarColumn}>
          {isLastInRun && (
            <AuthorTap onPress={props.onOpenAuthor}>
              <View
                accessible
                accessibilityRole='button'
                accessibilityLabel={`About ${author.name}`}
                onAccessibilityTap={props.onOpenAuthor}
              >
                <Avatar name={author.name} color={author.color} size={30} />
              </View>
            </AuthorTap>
          )}
        </View>
      )}
      <View style={[styles.column, isMine ? styles.end : styles.start]}>
        <View
          testID={`message-${message.id}`}
          style={[
            styles.bubble,
            { backgroundColor: isAccent ? theme.accent : theme.bubbleIn },
            isMine
              ? { borderBottomRightRadius: isLastInRun ? 6 : 18 }
              : { borderBottomLeftRadius: isLastInRun ? 6 : 18 },
            isImportant && { borderWidth: 1.5, borderColor: IMPORTANT },
            isMine && !isAccent && [styles.pending, { borderColor: theme.textMuted }],
            props.isHighlighted && { borderWidth: 2, borderColor: theme.text },
          ]}
        >
          <View
            // One element for screen readers, read as who wrote what and when, with its menu and quote as actions
            accessible
            accessibilityLabel={`${isMine ? 'You' : author.name}: ${
              isDeleted ? props.deletedLine : stripFormatting(toEditableText(message.content, props.nameOf))
            }${attachments.length > 0 ? `, ${attachments.map((attachment) => attachmentLine(attachment).text).join(', ')}` : ''}${props.isUnheard ? ', not played yet' : ''}${kindText}, ${time}${props.tick ? `, ${TICK_WORDS[props.tick]}` : ''}`}
            accessibilityActions={[
              ...(props.onOpenActions ? [{ name: 'longpress', label: 'More' }] : []),
              ...(props.onOpenAuthor ? [{ name: 'author', label: `About ${author.name}` }] : []),
              ...(repliedTo ? [{ name: 'quoted', label: `Go to ${repliedTo.authorName}'s message` }] : []),
              ...(link ? [{ name: 'link', label: 'Open the link' }] : []),
              ...(props.mediaActions ?? []).map(({ name, label }) => ({ name, label })),
              ...hashtags.map((tag) => ({ name: `hashtag-${tag}`, label: `Search #${tag} in this room` })),
              ...phones.map((number, index) => ({
                name: `phone-${String(index)}`,
                label: `Call or message ${number.text}`,
              })),
            ]}
            onAccessibilityAction={({ nativeEvent }) => {
              if (nativeEvent.actionName === 'longpress') props.onOpenActions?.()
              if (nativeEvent.actionName === 'author') props.onOpenAuthor?.()
              if (nativeEvent.actionName === 'quoted') props.onPressQuote()
              props.mediaActions?.find((action) => action.name === nativeEvent.actionName)?.run()
              const tag = hashtags.find((each) => nativeEvent.actionName === `hashtag-${each}`)
              if (tag) props.onHashtag?.(tag)
              const number = phones.find((_, index) => nativeEvent.actionName === `phone-${String(index)}`)
              if (number) props.onPhone?.(number)
              if (nativeEvent.actionName === 'link' && link) {
                Linking.openURL(link).catch((error: unknown) => {
                  console.warn('[ROOM] Could not open the link', error)
                })
              }
            }}
          >
            {!isMine && isFirstInRun && (
              <View style={styles.author}>
                <AuthorTap onPress={props.onOpenAuthor}>
                  <Text style={[styles.authorName, { color: author.color }]} numberOfLines={1}>
                    {author.name}
                  </Text>
                </AuthorTap>
                <LabelChips labels={author.labels} />
              </View>
            )}
            {content}
          </View>
          {/* Its own elements, so screen readers reach its options and buttons */}
          {props.card}
          {/* The time and ticks are read in the message's label */}
          <View style={styles.meta} accessibilityElementsHidden importantForAccessibility='no-hide-descendants'>
            {Boolean(message.edited_at) && !isDeleted && (
              <Text style={[styles.metaText, { color: mutedColor }]}>edited</Text>
            )}
            <Text style={[styles.metaText, { color: mutedColor }]}>{time}</Text>
            {props.tick && (
              <View accessible accessibilityLabel={TICK_WORDS[props.tick]}>
                <TickIcon tick={props.tick} color={mutedColor} readColor={theme.onAccent} />
              </View>
            )}
          </View>
        </View>
        {props.reactions.length > 0 && (
          <View style={styles.reactions}>
            {props.reactions.map((reaction) => (
              <Pressable
                key={reaction.emoji}
                testID={`reaction-${message.id}-${reaction.emoji}`}
                accessibilityRole='button'
                accessibilityLabel={`${reaction.emoji} ${reaction.count}${reaction.isMine ? ', yours' : ''}`}
                accessibilityHint='Hold for who reacted'
                accessibilityState={{ disabled: !props.canReact }}
                hitSlop={{ top: 10, bottom: 10, left: 2, right: 2 }}
                style={[
                  styles.reaction,
                  {
                    backgroundColor: reaction.isMine ? `${theme.accent}26` : theme.surface,
                    borderColor: reaction.isMine ? theme.accent : theme.line,
                  },
                ]}
                onPress={
                  props.canReact
                    ? () => {
                        props.onReact(reaction.emoji)
                      }
                    : undefined
                }
                onLongPress={props.onShowReactions}
              >
                <Text style={styles.reactionEmoji}>{reaction.emoji}</Text>
                <Text style={[styles.reactionCount, { color: theme.text }]}>{reaction.count}</Text>
              </Pressable>
            ))}
          </View>
        )}
        {props.threadReplies > 0 && props.onOpenThread && (
          <Pressable
            testID={`thread-${message.id}`}
            accessibilityRole='button'
            accessibilityHint='Opens the thread'
            hitSlop={8}
            onPress={props.onOpenThread}
          >
            <Text style={[styles.thread, { color: theme.accent }]}>
              {props.threadReplies} {props.threadReplies === 1 ? 'reply' : 'replies'}
            </Text>
          </Pressable>
        )}
      </View>
    </View>
  )
}

export default MessageBubble

// A tap on the author's name or avatar. A gesture, not a Pressable, so a hold still reaches the bubble's long press
const AuthorTap = ({ onPress, children }: { onPress: (() => void) | undefined; children: ReactNode }) => {
  const tap = useTapGesture({
    enabled: Boolean(onPress),
    onActivate: () => {
      'worklet'
      if (onPress) scheduleOnRN(onPress)
    },
  })

  return <GestureDetector gesture={tap}>{children}</GestureDetector>
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', paddingHorizontal: 10, marginTop: 2, gap: 6 },
  runStart: { marginTop: 10 },
  start: { justifyContent: 'flex-start', alignItems: 'flex-start' },
  end: { justifyContent: 'flex-end', alignItems: 'flex-end' },
  avatarColumn: { width: 30, alignSelf: 'flex-end' },
  column: { maxWidth: '80%' },
  faintTick: { opacity: 0.5 },
  pending: { borderWidth: 1, borderStyle: 'dashed' },
  bubble: { borderRadius: 18, paddingHorizontal: 12, paddingVertical: 7 },
  author: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 2 },
  authorName: { fontWeight: '600', fontSize: 13, flexShrink: 1 },
  content: { gap: 6 },
  deleted: { fontSize: 15, fontStyle: 'italic' },
  importantLabel: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  importantText: { fontSize: 12, fontWeight: '700' },
  forwarded: { fontSize: 12, fontStyle: 'italic' },
  quote: { borderLeftWidth: 3, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 4 },
  quoteName: { fontWeight: '600', fontSize: 13 },
  attachment: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  poll: { gap: 4 },
  pollKind: { fontWeight: '700' },
  pollQuestion: { fontSize: 16, fontWeight: '600' },
  attachmentText: { fontSize: 15, fontWeight: '500', flexShrink: 1 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-end', marginTop: 2 },
  metaText: { fontSize: 11 },
  reactions: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: 4 },
  reaction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  reactionEmoji: { fontSize: 14 },
  reactionCount: { fontSize: 12, fontWeight: '600' },
  thread: { fontSize: 13, fontWeight: '600', marginTop: 4 },
  hidden: { paddingHorizontal: 46, paddingVertical: 4 },
  hiddenText: { fontSize: 13 },
})
