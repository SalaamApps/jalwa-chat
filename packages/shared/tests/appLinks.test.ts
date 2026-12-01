import { describe, expect, it } from 'vitest'

import { appLinkOf, messageLinkOf, messageOfLink } from '../src/appLinks.ts'

const ids = { roomId: '01a22e50-dadb-7f14-8fb5-9f411ff44401', messageId: '01a22e50-d881-7cdf-a416-7b7ed8bc3cd4' }

describe('appLinkOf', () => {
  it('should join the address and path with one slash', () => {
    expect(appLinkOf('https://jalwa.chat', 'invite')).toBe('https://jalwa.chat/invite')
    expect(appLinkOf('https://jalwa.chat/', 'invite')).toBe('https://jalwa.chat/invite')
    expect(appLinkOf('jalwa://', 'invite')).toBe('jalwa://invite')
  })
})

describe('messageLinkOf and messageOfLink', () => {
  it('should name the room and message, and read them back from the link or the path the app is given', () => {
    const link = messageLinkOf('https://jalwa.chat', ids)

    expect(link).toBe(`https://jalwa.chat/message/${ids.roomId}/${ids.messageId}`)
    expect(messageOfLink(link)).toEqual(ids)
    expect(messageOfLink(`/message/${ids.roomId}/${ids.messageId}/`)).toEqual(ids)
    expect(messageOfLink(messageLinkOf('jalwa://', ids))).toEqual(ids)
  })

  it('should find nothing in other links', () => {
    expect(messageOfLink(`https://jalwa.chat/messages/${ids.roomId}/${ids.messageId}`)).toBeNull()
    expect(messageOfLink(`https://jalwa.chat/message/${ids.roomId}`)).toBeNull()
    expect(messageOfLink('https://jalwa.chat/message/abc/def')).toBeNull()
  })
})
