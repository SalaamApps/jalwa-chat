import { MENTION_ALL, MENTION_IMPORTANT } from '@jalwa/shared/mentions'

type Person = { user_id: string; name: string | null }

const PERSON_TOKEN = /<@([0-9a-f-]{36})>/gi

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * Turns what someone typed into a message's stored text: "@Name" of a room member becomes "<@id>", and "@all" and
 * "@important" become their tokens. Longer names go first, so "@Sam Lee" wins over "@Sam".
 *
 * @example
 * toMessageContent('Hi @Sam', [{ user_id: id, name: 'Sam' }]) // 'Hi <@id>'
 */
export const toMessageContent = (text: string, people: Person[]): string => {
  let content = text.replace(/@all\b/g, MENTION_ALL).replace(/@important\b/g, MENTION_IMPORTANT)
  const named = people.filter((person) => person.name).toSorted((a, b) => (b.name ?? '').length - (a.name ?? '').length)
  for (const person of named) {
    content = content.replace(new RegExp(`@${escapeRegExp(person.name ?? '')}(?!\\w)`, 'g'), `<@${person.user_id}>`)
  }
  return content
}

// The other way, for editing a message: tokens become the "@Name" people typed
export const toEditableText = (content: string, nameOf: (userId: string) => string): string =>
  content
    .replace(PERSON_TOKEN, (_token, userId: string) => `@${nameOf(userId)}`)
    .replaceAll(MENTION_ALL, '@all')
    .replaceAll(MENTION_IMPORTANT, '@important')
