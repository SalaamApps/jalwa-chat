import { stripFormatting } from '@jalwa/shared/formatting'
import { neutraliseGroupMentions, PERSON_PATTERN } from '@jalwa/shared/mentions'
import type { Kysely } from 'kysely'

import type { Database, Message } from '../../database/types.ts'

// Enough for a long announcement in full, which a notification shows when it is opened out. In characters as people
// see them, so an emoji isn't cut in half
const BODY_MAX_LENGTH = 1000
const GRAPHEMES = new Intl.Segmenter('en', { granularity: 'grapheme' })

/**
 * The title and body a message's push shows: the room's name, then the sender's name and the text, without its
 * formatting, with each mention shown as the person's name and long text cut short. A poll or an event, which has no
 * text, says what it is.
 */
const renderPushText = async (db: Kysely<Database>, message: Message, roomName: string) => {
  const mentionedIds = [...message.content.matchAll(PERSON_PATTERN)].map((match) => (match[1] ?? '').toLowerCase())
  const people = await db
    .selectFrom('app.user')
    .select(['id', 'name', 'preferred_name'])
    .where('id', 'in', [message.author_user_id, ...mentionedIds])
    .execute()
  const nameOf = (userId: string) => {
    const person = people.find((row) => row.id === userId)
    return person?.preferred_name ?? person?.name ?? 'Deleted user'
  }

  const text = neutraliseGroupMentions(
    stripFormatting(message.content).replace(PERSON_PATTERN, (_, userId: string) => `@${nameOf(userId.toLowerCase())}`),
  ).trim()
  const shown = text || (await describeWithoutText(db, message.id))
  const body = [...GRAPHEMES.segment(`${nameOf(message.author_user_id)}: ${shown}`)].map(({ segment }) => segment)

  return {
    title: roomName,
    body: body.length > BODY_MAX_LENGTH ? `${body.slice(0, BODY_MAX_LENGTH - 1).join('')}…` : body.join(''),
  }
}

export default renderPushText

const describeWithoutText = async (db: Kysely<Database>, messageId: string) => {
  const [event, poll] = await Promise.all([
    db
      .selectFrom('sync.calendar_event')
      .innerJoin('app.workspace', 'app.workspace.id', 'sync.calendar_event.workspace_id')
      .select(['sync.calendar_event.title', 'sync.calendar_event.starts_at', 'app.workspace.time_zone'])
      .where('sync.calendar_event.message_id', '=', messageId)
      .executeTakeFirst(),
    db.selectFrom('sync.poll').select('question').where('message_id', '=', messageId).executeTakeFirst(),
  ])
  if (event) return `Event: ${event.title}, ${formatEventStart(event.starts_at, event.time_zone)}`
  if (poll) return `Poll: ${poll.question}`
  return 'Sent an attachment'
}

// Such as "Thu 18 Dec, 14:00", in the workspace's time zone, which its people share
const formatEventStart = (startsAt: Date, timeZone: string) =>
  new Intl.DateTimeFormat('en-GB', {
    timeZone,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(startsAt)
