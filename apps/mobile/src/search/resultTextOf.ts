import { toEditableText } from '@jalwa/client/mentionText'
import messagePreviewOf from '@jalwa/client/messagePreviewOf'
import type { MessageSearchRow } from '@jalwa/client/messageSearch'
import { stripFormatting } from '@jalwa/shared/formatting'

import { markWords } from './searchWords.ts'

// What's left of a mention a snippet cut through, which can't be shown as a name
const CUT_MENTION = /<@[^>\s]*>?|@[0-9a-f]{8}-[0-9a-f-]*/g

/**
 * A message a search found as one line, its matched words marked for MarkedText: its text, with mentions as names and
 * no formatting, its poll's question, or what it holds in words when it has no text.
 */
const resultTextOf = (row: MessageSearchRow, words: string[], nameOf: (userId: string) => string) => {
  if (row.poll_question !== null) return `Poll: ${markWords(row.poll_question, words)}`
  const text = stripFormatting(toEditableText(row.snippet, nameOf))
    .replace(CUT_MENTION, '@…')
    .replace(/\s+/g, ' ')
    .trim()
  if (text) return text
  return (
    messagePreviewOf(
      {
        content: null,
        attachmentKind: row.attachment_kind,
        attachmentCount: row.attachment_count,
        attachmentName: row.attachment_name,
        attachmentDurationMs: row.attachment_duration_ms,
        pollQuestion: null,
        hasTask: false,
      },
      nameOf,
    ) || 'A message'
  )
}

export default resultTextOf
