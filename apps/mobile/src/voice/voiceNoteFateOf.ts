import type { Recording } from './useVoiceRecorder.ts'

// A note shorter than this was a slip, not a message
export const MIN_NOTE_MS = 700

/**
 * What becomes of a note stopped to send: a slip is dropped, a silent one waits in its draft to send anyway or delete,
 * as silent notes went out unnoticed in the pilot, and any other is sent.
 */
const voiceNoteFateOf = (note: Pick<Recording, 'durationMs' | 'isSilent'> | null) => {
  if (!note || note.durationMs < MIN_NOTE_MS) return 'slip'
  if (note.isSilent) return 'silent'
  return 'send'
}

export default voiceNoteFateOf
