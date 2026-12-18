import type { EmailList } from './emailListOf.ts'

// Enough for a class's parents at once, and a quarter of what one admin may send in a day
export const INVITES_AT_ONCE_MAX = 50

export type InviteEachResult = {
  invited: string[]
  // Refused, or never tried once something stopped the rest
  refused: string[]
  firstError: unknown
  // A refusal every address would get, such as too many invites today, which stopped the rest
  stopError: unknown
}

type InviteEachOptions = {
  isStopping: (error: unknown) => boolean
  // Once the screen has gone, nothing more is sent
  isCancelled?: () => boolean
}

// What stops a list being sent at all, before anything goes
export const emailListProblemOf = ({ emails, invalid }: EmailList): string | null => {
  if (invalid.length > 0) return `Check ${invalid.join(', ')}: it isn’t an email address.`
  if (emails.length === 0) return 'Type or paste at least one email address.'
  if (emails.length > INVITES_AT_ONCE_MAX) return `Invite up to ${INVITES_AT_ONCE_MAX} people at once.`
  return null
}

/**
 * Sends one invite per address, one after another, so one refusal leaves the others going and the result says which
 * went. A refusal that would repeat for every address stops it.
 */
export const inviteEach = async (
  emails: string[],
  send: (email: string) => Promise<void>,
  { isStopping, isCancelled = () => false }: InviteEachOptions,
): Promise<InviteEachResult> => {
  const result: InviteEachResult = { invited: [], refused: [], firstError: null, stopError: null }

  for (const [index, email] of emails.entries()) {
    if (isCancelled()) return result
    try {
      await send(email)
      result.invited.push(email)
    } catch (error) {
      result.refused.push(email)
      result.firstError ??= error
      if (isStopping(error)) {
        result.stopError = error
        result.refused.push(...emails.slice(index + 1))
        return result
      }
    }
  }

  return result
}

// Such as "3 sent. Couldn't invite 2 of them: That address has had too many invites."
export const refusalWordsOf = ({ invited, refused }: InviteEachResult, problem: string): string => {
  const sentWords = invited.length > 0 ? `${invited.length} sent. ` : ''
  const refusedWords = refused.length === 1 ? refused[0] : `${refused.length} of them`
  return `${sentWords}Couldn’t invite ${refusedWords}: ${problem}`
}
