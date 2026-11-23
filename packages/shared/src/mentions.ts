// How mentions are written in a message's text. The app shows a person's token as their name.
export const MENTION_ALL = '<!all>'
export const MENTION_IMPORTANT = '<!important>'

// Global, so use it only with matchAll and replace, which do not depend on where an earlier search stopped
export const PERSON_PATTERN = /<@([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})>/gi

export type Mentions = {
  userIds: string[]
  // Everyone who can read the message
  all: boolean
  // Everyone, with reminders for whoever has not read it
  important: boolean
}

/**
 * Finds who a message's text mentions: people by `<@id>`, and everyone by `<!all>` or `<!important>`.
 */
export const findMentions = (content: string): Mentions => ({
  userIds: [...new Set([...content.matchAll(PERSON_PATTERN)].map((match) => (match[1] ?? '').toLowerCase()))],
  all: content.includes(MENTION_ALL),
  important: content.includes(MENTION_IMPORTANT),
})

/**
 * Turns `<!all>` and `<!important>` into plain text, for someone who may not use them and for copies that notify
 * nobody, such as forwards.
 */
export const neutraliseGroupMentions = (content: string) =>
  content.replaceAll(MENTION_ALL, '@all').replaceAll(MENTION_IMPORTANT, '@important')
