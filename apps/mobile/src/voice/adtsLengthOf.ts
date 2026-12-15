// The sample rates an ADTS header's 4-bit index names, from ISO/IEC 14496-3
const SAMPLE_RATES = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350]
const HEADER_BYTES = 7
// Each AAC frame holds this many samples
const SAMPLES_PER_FRAME = 1024

/**
 * How long a raw AAC (ADTS) recording runs, from its frames, and how many bytes of it are whole frames. A recording
 * cut off by a dead battery ends part way through a frame, so the file is cut back to `wholeBytes` before it's sent.
 * Counting frames is exact where the recorder can't say: iOS gives no length for an ADTS file.
 *
 * Each frame starts with a 7-byte header: the sync word 0xFFF, then, among others, the sample rate's index in bits
 * 18-21, the frame's length in bytes, header included, in bits 30-42, and the number of AAC blocks less one in the
 * last two bits.
 */
const adtsLengthOf = (bytes: Uint8Array): { durationMs: number; wholeBytes: number } => {
  let offset = 0
  let seconds = 0

  while (offset + HEADER_BYTES <= bytes.length) {
    const [first = 0, second = 0, third = 0, fourth = 0, fifth = 0, sixth = 0, seventh = 0] = bytes.subarray(
      offset,
      offset + HEADER_BYTES,
    )
    if (first !== 0xff || (second & 0xf0) !== 0xf0) break
    const sampleRate = SAMPLE_RATES[(third >> 2) & 0x0f]
    const frameBytes = ((fourth & 0x03) << 11) | (fifth << 3) | (sixth >> 5)
    if (!sampleRate || frameBytes < HEADER_BYTES || offset + frameBytes > bytes.length) break

    seconds += (((seventh & 0x03) + 1) * SAMPLES_PER_FRAME) / sampleRate
    offset += frameBytes
  }

  return { durationMs: Math.round(seconds * 1000), wholeBytes: offset }
}

export default adtsLengthOf
