import { MENTION_ALL, MENTION_IMPORTANT, neutraliseGroupMentions, PERSON_PATTERN } from '@jalwa/shared/mentions'

type Person = { user_id: string; name: string | null }

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * Turns what someone typed into a message's stored text: "@Name" of a room member becomes "<@id>", and "@all" and
 * "@important" become their tokens. Longer names go first, so "@Sam Lee" wins over "@Sam".
 *
 * @example
 * toMessageContent('Hi @Sam', [{ user_id: id, name: 'Sam' }]) // 'Hi <@id>'
 */
export const toMessageContent = (text: string, people: Person[]): string => {
  // An @ counts only at the start or after a space, so an email address such as bob@all.com mentions nobody
  let content = text.replace(/(?<!\S)@all\b/g, MENTION_ALL).replace(/(?<!\S)@important\b/g, MENTION_IMPORTANT)
  const named = people.filter((person) => person.name).sort((a, b) => (b.name ?? '').length - (a.name ?? '').length)
  for (const person of named) {
    content = content.replace(
      new RegExp(`(?<!\\S)@${escapeRegExp(person.name ?? '')}(?!\\w)`, 'g'),
      `<@${person.user_id}>`,
    )
  }
  return content
}

// The other way, for editing a message: tokens become the "@Name" people typed
export const toEditableText = (content: string, nameOf: (userId: string) => string): string =>
  neutraliseGroupMentions(
    content.replace(PERSON_PATTERN, (_token, userId: string) => `@${nameOf(userId.toLowerCase())}`),
  )
