import { describe, expect, it } from 'vitest'

import adtsLengthOf from '../src/voice/adtsLengthOf.ts'

// One AAC frame of `frameBytes` at 22,050 Hz, mono, as the recorder writes them: a 7-byte header, then its audio
const frameOf = (frameBytes: number) => {
  const frame = new Uint8Array(frameBytes)
  frame.set([
    0xff,
    0xf1,
    (1 << 6) | (7 << 2),
    (1 << 6) | ((frameBytes >> 11) & 0x03),
    (frameBytes >> 3) & 0xff,
    ((frameBytes & 0x07) << 5) | 0x1f,
    0xfc,
  ])
  return frame
}

const joined = (...parts: Uint8Array[]) => {
  const bytes = new Uint8Array(parts.reduce((total, part) => total + part.length, 0))
  let offset = 0
  for (const part of parts) {
    bytes.set(part, offset)
    offset += part.length
  }
  return bytes
}

describe('adtsLengthOf', () => {
  it('should add up the length of every frame', () => {
    const bytes = joined(...Array.from({ length: 431 }, () => frameOf(140)))

    // 431 frames of 1,024 samples at 22,050 Hz is 20.0 seconds
    expect(adtsLengthOf(bytes)).toEqual({ durationMs: 20016, wholeBytes: 431 * 140 })
  })

  it('should leave out a frame cut off part way, as by a dead battery', () => {
    const bytes = joined(frameOf(140), frameOf(140), frameOf(140).subarray(0, 60))

    expect(adtsLengthOf(bytes)).toEqual({ durationMs: 93, wholeBytes: 280 })
  })

  it('should stop at bytes that are not a frame, and find nothing in an empty file', () => {
    expect(adtsLengthOf(joined(frameOf(140), new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8])))).toEqual({
      durationMs: 46,
      wholeBytes: 140,
    })
    expect(adtsLengthOf(new Uint8Array())).toEqual({ durationMs: 0, wholeBytes: 0 })
  })
})
