import type { ShareIntentFile } from 'expo-share-intent'
import { describe, expect, it } from 'vitest'

import { sharedContentOf, sharedSummaryOf, withSharedText } from '../src/share/sharedContent.ts'

const fileOf = (name: string, mimeType: string): ShareIntentFile => ({
  fileName: name,
  mimeType,
  path: `file:///shared/${name}`,
  size: 1000,
  width: null,
  height: null,
  duration: null,
})

describe('sharedContentOf', () => {
  it('should turn shared files into picked files, and keep the text', () => {
    const content = sharedContentOf({
      files: [{ ...fileOf('beach.jpg', 'image/jpeg'), width: 800, height: 600 }],
      text: ' Look! ',
      webUrl: null,
    })

    expect(content).toEqual({
      files: [
        {
          uri: 'file:///shared/beach.jpg',
          name: 'beach.jpg',
          contentType: 'image/jpeg',
          sizeBytes: 1000,
          width: 800,
          height: 600,
          durationMs: null,
        },
      ],
      text: 'Look!',
      isLink: false,
      leftOutCount: 0,
    })
  })

  it('should name a file that came without a name or type from its path', () => {
    const nameless = { ...fileOf('x', 'x'), fileName: null, mimeType: null, path: 'file:///shared/Trip%20plan.pdf' }
    const [file] = sharedContentOf({ files: [nameless as unknown as ShareIntentFile], text: null, webUrl: null }).files

    expect([file?.name, file?.contentType]).toEqual(['Trip plan.pdf', 'application/octet-stream'])
  })

  it('should take the link when no text came with it', () => {
    expect(sharedContentOf({ files: null, text: null, webUrl: 'https://jalwa.chat' }).text).toBe('https://jalwa.chat')
  })

  it('should keep as many files as a message holds, and count the rest', () => {
    const files = Array.from({ length: 12 }, (_, index) => fileOf(`${index}.pdf`, 'application/pdf'))
    const content = sharedContentOf({ files, text: null, webUrl: null })

    expect([content.files.length, content.leftOutCount]).toEqual([10, 2])
  })
})

describe('sharedSummaryOf', () => {
  it('should say what is being shared in a few words', () => {
    const photo = sharedContentOf({ files: [fileOf('a.jpg', 'image/jpeg')], text: null, webUrl: null })
    const mixed = sharedContentOf({
      files: [fileOf('a.jpg', 'image/jpeg'), fileOf('b.png', 'image/png'), fileOf('c.mov', 'video/quicktime')],
      text: 'Trip',
      webUrl: null,
    })

    expect(sharedSummaryOf(photo)).toBe('1 photo')
    expect(sharedSummaryOf(mixed)).toBe('2 photos, 1 video and a message')
    expect(sharedSummaryOf({ files: [], text: 'Hi', isLink: false, leftOutCount: 0 })).toBe('A message')
    expect(sharedSummaryOf(sharedContentOf({ files: null, text: null, webUrl: 'https://jalwa.chat' }))).toBe('A link')
  })
})

describe('withSharedText', () => {
  it('should add shared text after a draft, or be the draft when there is none', () => {
    expect(withSharedText('', 'https://jalwa.chat')).toBe('https://jalwa.chat')
    expect(withSharedText('Have a look ', 'https://jalwa.chat')).toBe('Have a look\n\nhttps://jalwa.chat')
  })
})
