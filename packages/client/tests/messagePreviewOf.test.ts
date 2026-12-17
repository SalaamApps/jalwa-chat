import { MENTION_ALL } from '@jalwa/shared/mentions'
import { AttachmentKind } from '@jalwa/shared/messages'
import { describe, expect, it } from 'vitest'

import messagePreviewOf from '../src/messagePreviewOf.ts'

const SAM = '0b3f4c1e-8d6a-4f2b-9c7e-1a2b3c4d5e6f'
const nameOf = (userId: string) => (userId === SAM ? 'Sam Lee' : 'Someone')
const message = (extra: Partial<Parameters<typeof messagePreviewOf>[0]> = {}) => ({
  content: null,
  attachmentKind: null,
  attachmentCount: 0,
  attachmentName: null,
  attachmentDurationMs: null,
  pollQuestion: null,
  hasTask: false,
  ...extra,
})

describe('messagePreviewOf', () => {
  it('should show mentions as names, drop formatting and keep to one line', () => {
    const content = `${MENTION_ALL} *Bring* your kit,\n<@${SAM.toUpperCase()}> too`
    expect(messagePreviewOf(message({ content }), nameOf)).toBe('@all Bring your kit, @Sam Lee too')
  })

  it('should say what a message holds when it is not only text', () => {
    const preview = (extra: Partial<Parameters<typeof messagePreviewOf>[0]>) => messagePreviewOf(message(extra), nameOf)

    expect(preview({ pollQuestion: 'Which day?' })).toBe('Poll: Which day?')
    expect(preview({ eventTitle: 'Parents’ evening' })).toBe('Event: Parents’ evening')
    expect(preview({ content: 'Read chapter 3', hasTask: true })).toBe('Task: Read chapter 3')
    expect(preview({ attachmentKind: AttachmentKind.audio, attachmentCount: 1, attachmentDurationMs: 62_400 })).toBe(
      'Voice note · 1:02',
    )
    expect(preview({ attachmentKind: AttachmentKind.file, attachmentCount: 1, attachmentName: 'rules.pdf' })).toBe(
      'File: rules.pdf',
    )
    expect(preview({ attachmentKind: AttachmentKind.image, attachmentCount: 1 })).toBe('Photo')
    expect(preview({ attachmentKind: AttachmentKind.video, attachmentCount: 1 })).toBe('Video')
    expect(preview({ attachmentKind: AttachmentKind.image, attachmentCount: 3 })).toBe('3 photos')
    expect(preview({ content: 'Look at this', attachmentKind: AttachmentKind.image, attachmentCount: 1 })).toBe(
      'Look at this',
    )
  })
})
