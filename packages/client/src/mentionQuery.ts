import { PERSON_PATTERN } from '@jalwa/shared/mentions'

/**
 * The name being typed after an @ just before the cursor, such as "sa" in "Hi @sa", or null when there is none. An @
 * inside a word, as in an email address, starts none.
 */
export const mentionQueryOf = (text: string, cursor: number) => {
  const before = text.slice(0, cursor)
  const match = /(?:^|\s)@([^\s@]{0,30})$/u.exec(before)
  return match ? (match[1] ?? '') : null
}

/** The text with the @ being typed replaced by "@Name ", and where the cursor goes after it. */
export const insertMention = (text: string, cursor: number, name: string) => {
  const query = mentionQueryOf(text, cursor) ?? ''
  const start = cursor - query.length - 1
  const inserted = `@${name} `
  return { text: `${text.slice(0, start)}${inserted}${text.slice(cursor)}`, cursor: start + inserted.length }
}

type Person = { user_id: string; name: string | null }

/**
 * Who each "@Name" in a message means, for toMessageContent. Where two people share a name, only the one the person
 * picked from the suggestions counts, and a name typed by hand mentions nobody rather than the wrong person.
 */
export const mentionablePeopleOf = (members: Person[], picked: ReadonlyMap<string, string>): Person[] => {
  const counts = new Map<string, number>()
  for (const member of members) if (member.name) counts.set(member.name, (counts.get(member.name) ?? 0) + 1)
  return members.filter(
    (member) => member.name && ((counts.get(member.name) ?? 0) === 1 || picked.get(member.name) === member.user_id),
  )
}

/**
 * Who each name in a message being changed means, from the mentions it already has, to pass to mentionablePeopleOf.
 * A name two people share then keeps meaning the one the message mentioned, as the person never picked it again.
 */
export const pickedMentionsOf = (content: string, members: Person[]): Map<string, string> => {
  const nameById = new Map(members.map((member) => [member.user_id, member.name]))
  const picked = new Map<string, string>()
  for (const [, mentionedId = ''] of content.matchAll(PERSON_PATTERN)) {
    const personId = mentionedId.toLowerCase()
    const name = nameById.get(personId)
    if (name) picked.set(name, personId)
  }
  return picked
}
