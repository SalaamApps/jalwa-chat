import { describe, expect, it } from 'vitest'

import { appLinkOf, channelOfTestUpdateLink, messageLinkOf, messageOfLink, testUpdateLinkOf } from '../src/appLinks.ts'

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

describe('testUpdateLinkOf and channelOfTestUpdateLink', () => {
  it('should name the channel, and read it back from the link or the path the app is given', () => {
    const link = testUpdateLinkOf('https://go.jalwachat.com', 'feature-x')

    expect(link).toBe('https://go.jalwachat.com/test-update/feature-x')
    expect(channelOfTestUpdateLink(link)).toBe('feature-x')
    expect(channelOfTestUpdateLink('/test-update/feature-x/')).toBe('feature-x')
    expect(channelOfTestUpdateLink(testUpdateLinkOf('jalwa://', 'feature-x'))).toBe('feature-x')
  })

  it('should find nothing in other links or in a channel the backend would refuse', () => {
    expect(channelOfTestUpdateLink('https://go.jalwachat.com/test-update/')).toBeNull()
    expect(channelOfTestUpdateLink('https://go.jalwachat.com/test-update/Feature_X')).toBeNull()
    expect(channelOfTestUpdateLink('https://go.jalwachat.com/test-update/a/b')).toBeNull()
    expect(channelOfTestUpdateLink(`https://go.jalwachat.com/test-update/${'a'.repeat(51)}`)).toBeNull()
  })
})
