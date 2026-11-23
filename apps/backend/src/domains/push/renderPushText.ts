import { stripFormatting } from '@jalwa/shared/formatting'
import { MENTION_ALL, MENTION_IMPORTANT } from '@jalwa/shared/mentions'
import type { Kysely } from 'kysely'

import type { Database, Message } from '../../database/types.ts'

const BODY_MAX_LENGTH = 180
const PERSON_TOKEN = /<@([0-9a-f-]{36})>/gi

/**
 * The title and body a message's push shows: the room's name, then the sender's name and the text, without its
 * formatting, with each mention shown as the person's name and long text cut short.
 */
const renderPushText = async (db: Kysely<Database>, message: Message, roomName: string) => {
  const mentionedIds = [...message.content.matchAll(PERSON_TOKEN)].map((match) => (match[1] ?? '').toLowerCase())
  const people = await db
    .selectFrom('app.user')
    .select(['id', 'name', 'preferred_name'])
    .where('id', 'in', [message.author_user_id, ...mentionedIds])
    .execute()
  const nameOf = (userId: string) => {
    const person = people.find((row) => row.id === userId)
    return person?.preferred_name ?? person?.name ?? 'Deleted user'
  }

  const text = stripFormatting(message.content)
    .replace(PERSON_TOKEN, (_, userId: string) => `@${nameOf(userId.toLowerCase())}`)
    .replaceAll(MENTION_ALL, '@all')
    .replaceAll(MENTION_IMPORTANT, '@important')
    .trim()
  const shown = text || 'Sent an attachment'
  const body = `${nameOf(message.author_user_id)}: ${shown}`

  return {
    title: roomName,
    body: body.length > BODY_MAX_LENGTH ? `${body.slice(0, BODY_MAX_LENGTH - 1)}…` : body,
  }
}

export default renderPushText
