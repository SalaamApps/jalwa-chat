// The usual choices for how long the archive keeps messages; the backend takes any number of days from 30 to 3650
const RETENTION_CHOICES = [
  { days: 30, label: '30 days' },
  { days: 90, label: '90 days' },
  { days: 182, label: '6 months' },
  { days: 365, label: '1 year' },
  { days: 730, label: '2 years' },
  { days: 1825, label: '5 years' },
  { days: 3650, label: '10 years' },
]

/** The choices for how long the archive keeps messages, with the one set now among them even if it's none of these. */
export const retentionOptionsOf = (currentDays: number) => {
  const choices = RETENTION_CHOICES.some((choice) => choice.days === currentDays)
    ? RETENTION_CHOICES
    : [...RETENTION_CHOICES, { days: currentDays, label: `${currentDays} days` }].sort((a, b) => a.days - b.days)
  return choices.map((choice) => ({ label: choice.label, value: String(choice.days) }))
}

/**
 * The words typed to block, as the backend takes them: one word each, so spaces, commas and new lines split them.
 *
 * @example
 * blockedWordsOf(' rude, silly\nnasty ') // ['rude', 'silly', 'nasty']
 */
export const blockedWordsOf = (text: string) => text.split(/[\s,]+/).filter(Boolean)
