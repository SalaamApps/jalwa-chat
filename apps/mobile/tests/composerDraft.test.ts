import { describe, expect, it } from 'vitest'

import { draftKeyOf, draftPreviewOf, filesDraftOf, quoteOf, voiceDraftOf } from '../src/room/composerDraft.ts'

const photo = { uri: 'ph://1', name: 'IMG_1.HEIC', contentType: 'image/heic', sizeBytes: 2000 }
const pdf = { uri: 'file:///cache/plan.pdf', name: 'plan.pdf', contentType: 'application/pdf', sizeBytes: null }

describe('draftKeyOf', () => {
  it("should keep a room's, a thread's and a private task thread's drafts apart", () => {
    expect(draftKeyOf('science')).toBe('science')
    expect(draftKeyOf('science', { threadId: 'm1' })).toBe('science/m1')
    expect(draftKeyOf('science', { threadId: 'm1', threadUserId: 'ali' })).toBe('science/m1/ali')
  })
})

describe('composer drafts', () => {
  it('should read back what the composer kept', () => {
    const quote = { messageId: 'm1', authorName: 'Sam', authorColor: '#123456', text: 'Bring goggles' }
    expect(quoteOf(JSON.stringify(quote))).toEqual(quote)
    expect(filesDraftOf(JSON.stringify({ files: [photo, pdf], caption: 'Trip', isHd: true }))).toEqual({
      files: [photo, pdf],
      caption: 'Trip',
      isHd: true,
    })
    expect(voiceDraftOf(JSON.stringify({ fileName: 'n.aac', durationMs: null, waveform: null }))).toEqual({
      fileName: 'n.aac',
      durationMs: null,
      waveform: null,
    })
  })

  it('should take none from a missing or unreadable draft, rather than failing the room', () => {
    for (const json of [null, '', 'not json', '[]', '{"messageId":1}']) {
      expect(quoteOf(json)).toBeNull()
      expect(filesDraftOf(json)).toBeNull()
      expect(voiceDraftOf(json)).toBeNull()
    }
    expect(filesDraftOf(JSON.stringify({ files: [{ uri: 'x' }] }))).toBeNull()
  })
})

describe('draftPreviewOf', () => {
  it('should show the text first, then a voice note, then the photos and files', () => {
    const voice = JSON.stringify({ fileName: 'n.aac', durationMs: 4000, waveform: [] })
    const files = JSON.stringify({ files: [photo, pdf], caption: '', isHd: false })

    expect(draftPreviewOf({ content: 'See you', files, voice })).toBe('See you')
    expect(draftPreviewOf({ content: '', files, voice })).toBe('Voice note')
    expect(draftPreviewOf({ content: '', files, voice: null })).toBe('2 photos and files')
    expect(draftPreviewOf({ content: '', files: JSON.stringify({ files: [photo], caption: '' }), voice: null })).toBe(
      'Photo',
    )
    expect(
      draftPreviewOf({ content: null, files: JSON.stringify({ files: [pdf], caption: 'Plan' }), voice: null }),
    ).toBe('Plan')
    expect(draftPreviewOf({ content: '  ', files: null, voice: null })).toBeNull()
  })
})
