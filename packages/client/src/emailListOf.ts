// Pasted text past this is not a list of people, and matching it would hold up typing
const TEXT_MAX_LENGTH = 20_000
// Something with an @ in it, the way addresses sit in a pasted list such as "Sara Ahmed <sara@example.com>, ...". An
// apostrophe belongs to some addresses, such as o'brien@example.com, so it doesn't end one
const ADDRESS_LIKE = /[^\s,;<>"()]+@[^\s,;<>"()]+/g
// Close to what the backend's z.email() takes, so a typo is caught here rather than refused after sending
const EMAIL = /^(?!\.)(?!.*\.\.)[\w'+.!#$%&*/=?^`{|}~-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/

export type EmailList = {
  emails: string[]
  // What looks like an address but can't be one, such as "sara@school", to show before anything is sent
  invalid: string[]
}

/**
 * Picks the email addresses out of typed or pasted text, each once, in order. Names, quotes and separators around
 * them, as an email app or a spreadsheet copies them, are left out.
 */
export const emailListOf = (text: string): EmailList => {
  const seen = new Set<string>()
  const emails: string[] = []
  const invalid: string[] = []

  for (const match of text.slice(0, TEXT_MAX_LENGTH).match(ADDRESS_LIKE) ?? []) {
    const address = match
      .replace(/^mailto:/i, '')
      .replace(/^'+|'+$/g, '')
      .replace(/[.:!?]+$/, '')
    const key = address.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    if (EMAIL.test(address)) emails.push(address)
    else invalid.push(address)
  }

  return { emails, invalid }
}

export default emailListOf
