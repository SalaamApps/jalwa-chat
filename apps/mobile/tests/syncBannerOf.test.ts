import { describe, expect, it } from 'vitest'

import syncBannerOf from '../src/sync/syncBannerOf.ts'

const status = (extra: Partial<Parameters<typeof syncBannerOf>[0]> = {}) => ({
  connected: true,
  connecting: false,
  hasSynced: true,
  downloadError: undefined,
  ...extra,
})

describe('syncBannerOf', () => {
  it('should say offline when not connected and not trying, or when trying keeps failing', () => {
    expect(syncBannerOf(status({ connected: false }))).toBe('offline')
    expect(syncBannerOf(status({ connected: false, connecting: true, downloadError: new Error('down') }))).toBe(
      'offline',
    )
  })

  it('should say still syncing until every message is on the phone, and nothing after', () => {
    expect(syncBannerOf(status({ connected: false, connecting: true }))).toBe(null)
    expect(syncBannerOf(status({ hasSynced: false }))).toBe('syncing')
    expect(syncBannerOf(status())).toBe(null)
  })
})
