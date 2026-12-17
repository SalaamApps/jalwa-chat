import { describe, expect, it } from 'vitest'

import voiceNoteFateOf from '../src/voice/voiceNoteFateOf.ts'

describe('voiceNoteFateOf', () => {
  it('should drop a slip, even a silent one', () => {
    expect(voiceNoteFateOf(null)).toBe('slip')
    expect(voiceNoteFateOf({ durationMs: 300, isSilent: true })).toBe('slip')
  })

  it('should keep a silent note back rather than send it', () => {
    expect(voiceNoteFateOf({ durationMs: 5000, isSilent: true })).toBe('silent')
  })

  it("should send a note with sound, or one sent from its draft, where silence isn't known", () => {
    expect(voiceNoteFateOf({ durationMs: 5000, isSilent: false })).toBe('send')
    expect(voiceNoteFateOf({ durationMs: 5000 })).toBe('send')
  })
})
