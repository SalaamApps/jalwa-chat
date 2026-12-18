// Something with an @ in it, the way addresses sit in a pasted list such as "Sara Ahmed <sara@example.com>, ..."
const ADDRESS_LIKE = /[^\s,;<>"'()]+@[^\s,;<>"'()]+/g
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export type EmailList = {
  emails: string[]
  // What looks like an address but can't be one, such as "sara@school", to show before anything is sent
  invalid: string[]
}

/**
 * Picks the email addresses out of typed or pasted text, each once, in order. Names and separators around them, as an
 * email app or a spreadsheet copies them, are left out.
 */
export const emailListOf = (text: string): EmailList => {
  const seen = new Set<string>()
  const emails: string[] = []
  const invalid: string[] = []

  for (const match of text.match(ADDRESS_LIKE) ?? []) {
    const address = match.replace(/^mailto:/i, '').replace(/[.]+$/, '')
    const key = address.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    if (EMAIL.test(address)) emails.push(address)
    else invalid.push(address)
  }

  return { emails, invalid }
}

export default emailListOf
