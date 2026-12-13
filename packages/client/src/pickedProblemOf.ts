import { ATTACHMENTS_PER_MESSAGE_MAX, FILE_MAX_BYTES } from '@jalwa/shared/limits'

/**
 * What stops these files going in one message, in words, or null: too many, one too big, or an empty one. A size not
 * known yet passes here, and is checked again once the file is copied.
 */
const pickedProblemOf = (files: { name: string; sizeBytes: number | null }[]) => {
  if (files.length > ATTACHMENTS_PER_MESSAGE_MAX) {
    return `A message can hold up to ${ATTACHMENTS_PER_MESSAGE_MAX} photos or files.`
  }
  const tooBig = files.find((file) => (file.sizeBytes ?? 0) > FILE_MAX_BYTES)
  if (tooBig) return `${tooBig.name} is over ${FILE_MAX_BYTES / 1024 / 1024} MB, the most Jalwa sends.`
  const empty = files.find((file) => file.sizeBytes === 0)
  if (empty) return `${empty.name} is empty.`
  return null
}

export default pickedProblemOf
