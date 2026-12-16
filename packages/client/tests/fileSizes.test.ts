import { describe, expect, it } from 'vitest'

import { formatDuration, formatSize } from '../src/fileSizes.ts'

describe('formatSize and formatDuration', () => {
  it('should read as people say them', () => {
    expect([formatSize(512), formatSize(820 * 1024), formatSize(4.24 * 1024 * 1024)]).toEqual([
      '512 bytes',
      '820 KB',
      '4.2 MB',
    ])
    expect([formatDuration(42_000), formatDuration(65_000), formatDuration(3_909_000)]).toEqual([
      '0:42',
      '1:05',
      '1:05:09',
    ])
  })
})
