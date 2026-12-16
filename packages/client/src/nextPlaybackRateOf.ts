// The speeds a voice note plays at, in the order its speed button steps through them
export const PLAYBACK_RATES = [1, 1.5, 2] as const

export type PlaybackRate = (typeof PLAYBACK_RATES)[number]

/** The speed after this one on a voice note's speed button, back to 1× after the fastest. */
const nextPlaybackRateOf = (rate: PlaybackRate): PlaybackRate =>
  PLAYBACK_RATES[(PLAYBACK_RATES.indexOf(rate) + 1) % PLAYBACK_RATES.length] ?? 1

export default nextPlaybackRateOf
