import { stripFormatting } from '@jalwa/shared/formatting'
import { neutraliseGroupMentions, PERSON_PATTERN } from '@jalwa/shared/mentions'
import { AttachmentKind } from '@jalwa/shared/messages'

type LastMessage = {
  content: string | null
  attachmentKind: AttachmentKind | null
  attachmentCount: number
  attachmentName: string | null
  attachmentDurationMs: number | null
  pollQuestion: string | null
  // Left out where a message can't be an event's, such as a search result's line
  eventTitle?: string | null
  hasTask: boolean
}

const formatDuration = (durationMs: number) => {
  const seconds = Math.round(durationMs / 1000)
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

/**
 * A message as one line of plain text, for a room list row or a push: mentions as names, no formatting, and what it
 * holds in words when it is a poll, an event, a task, a voice note or files. No emoji, as the app's own words use none.
 *
 * @example
 * messagePreviewOf({ content: 'Hi <@id>', ... }, nameOf) // 'Hi @Sam'
 */
const messagePreviewOf = (message: LastMessage, nameOf: (userId: string) => string) => {
  const text = stripFormatting(
    neutraliseGroupMentions(message.content ?? '').replace(PERSON_PATTERN, (_token, userId: string) => {
      return `@${nameOf(userId.toLowerCase())}`
    }),
  )
    .replace(/\s+/g, ' ')
    .trim()

  if (message.pollQuestion !== null) return `Poll: ${message.pollQuestion}`
  if (message.eventTitle) return `Event: ${message.eventTitle}`
  if (message.hasTask) return `Task: ${text}`
  if (message.attachmentKind === AttachmentKind.audio) {
    return `Voice note · ${formatDuration(message.attachmentDurationMs ?? 0)}`
  }
  if (text || !message.attachmentKind) return text
  if (message.attachmentKind === AttachmentKind.file) return `File: ${message.attachmentName ?? 'untitled'}`

  const noun = message.attachmentKind === AttachmentKind.video ? 'Video' : 'Photo'
  // Named after the first, as several are nearly always photos sent together
  return message.attachmentCount > 1 ? `${message.attachmentCount} ${noun.toLowerCase()}s` : noun
}

export default messagePreviewOf
