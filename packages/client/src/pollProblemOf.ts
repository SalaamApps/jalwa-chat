import { POLL_OPTION_MAX_LENGTH, POLL_OPTIONS_MIN, POLL_QUESTION_MAX_LENGTH } from '@jalwa/shared/limits'

/** What stops a poll being sent, in a sentence to show, or null when it can go. Blank options are left out. */
const pollProblemOf = (question: string, options: string[]) => {
  const filled = options.map((option) => option.trim()).filter(Boolean)
  if (!question.trim()) return 'Write the question.'
  if (question.trim().length > POLL_QUESTION_MAX_LENGTH) {
    return `Keep the question to ${POLL_QUESTION_MAX_LENGTH} characters.`
  }
  if (filled.length < POLL_OPTIONS_MIN) return `Give at least ${POLL_OPTIONS_MIN} answers.`
  if (filled.some((option) => option.length > POLL_OPTION_MAX_LENGTH)) {
    return `Keep each answer to ${POLL_OPTION_MAX_LENGTH} characters.`
  }
  if (new Set(filled.map((option) => option.toLowerCase())).size < filled.length) return 'Give each answer once.'
  return null
}

export default pollProblemOf
