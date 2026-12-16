// How many bars a voice note's waveform keeps; the backend takes up to 128
export const WAVEFORM_BARS = 64
// Below this peak a recording heard nothing: a covered or broken microphone, or one another app holds. Speech peaks
// far above it
export const SILENT_PEAK = 0.01

/**
 * A voice note's waveform to save: the recorder's peaks, from 0 to 1, in WAVEFORM_BARS groups, each its loudest,
 * scaled so the loudest bar is 255. A quiet note still fills its height, as only its shape matters.
 */
const waveformOf = (peaks: number[], bars = WAVEFORM_BARS) => {
  if (peaks.length === 0) return []
  const count = Math.min(bars, peaks.length)
  const grouped = Array.from({ length: count }, (_, index) => {
    const start = Math.floor((index * peaks.length) / count)
    const end = Math.max(start + 1, Math.floor(((index + 1) * peaks.length) / count))
    return Math.max(...peaks.slice(start, end))
  })
  const loudest = Math.max(...grouped)
  return grouped.map((peak) => (loudest > 0 ? Math.round((peak / loudest) * 255) : 0))
}

export default waveformOf
