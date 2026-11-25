import { describe, expect, it } from 'vitest'

import ApiError from '../src/api/ApiError.ts'
import voiceQueueOf from '../src/voice/voiceQueueOf.ts'
import waveformOf from '../src/voice/waveformOf.ts'
import albumLayoutOf, { nearestTileOf } from '../src/attachments/albumLayoutOf.ts'
import {
  contentTypeOf,
  formatDuration,
  formatSize,
  isPassingFailure,
  isShownImage,
  pickedProblemOf,
  shrunkSizeOf,
} from '../src/attachments/pickedFiles.ts'

describe('shrunkSizeOf', () => {
  it('should bring the long side down to 1600, keeping the shape, and leave a small photo alone', () => {
    expect(shrunkSizeOf(4032, 3024)).toEqual({ width: 1600, height: 1200 })
    expect(shrunkSizeOf(3024, 4032)).toEqual({ width: 1200, height: 1600 })
    expect(shrunkSizeOf(1200, 900)).toBeNull()
  })
})

describe('pickedProblemOf', () => {
  it('should refuse more than ten files, or one over 100 MB', () => {
    const file = { name: 'a.jpg', sizeBytes: 1000 }
    expect(pickedProblemOf([file])).toBeNull()
    expect(pickedProblemOf(Array.from({ length: 11 }, () => file))).toBe('A message can hold up to 10 photos or files.')
    expect(pickedProblemOf([{ name: 'film.mov', sizeBytes: 101 * 1024 * 1024 }])).toBe(
      'film.mov is over 100 MB, the most Jalwa sends.',
    )
    expect(pickedProblemOf([{ name: 'blank.txt', sizeBytes: 0 }])).toBe('blank.txt is empty.')
    // A size not known yet is checked again on the copy
    expect(pickedProblemOf([{ name: 'clip.mov', sizeBytes: null }])).toBeNull()
  })
})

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

describe('albumLayoutOf', () => {
  const photo = { width: 1600, height: 1200 }

  it('should draw one photo at its shape, kept between upright and wide', () => {
    expect(albumLayoutOf([photo], 200).height).toBe(150)
    expect(albumLayoutOf([{ width: 100, height: 1000 }], 200).height).toBe(280)
    expect(albumLayoutOf([{ width: null, height: null }], 200).height).toBe(200)
  })

  it('should put three as one large beside two, and five or more in four with how many more', () => {
    const three = albumLayoutOf([photo, photo, photo], 202)
    expect(three.tiles.map(({ left, top, width, height }) => [left, top, width, height])).toEqual([
      [0, 0, 100, 202],
      [102, 0, 100, 100],
      [102, 102, 100, 100],
    ])
    const six = albumLayoutOf(
      Array.from({ length: 6 }, () => photo),
      202,
    )
    expect(six.tiles).toHaveLength(4)
    expect(six.more).toBe(2)
  })
})

describe('contentTypeOf', () => {
  it('should know photos and videos by their extension, in any case', () => {
    expect([
      contentTypeOf('IMG_1.HEIC'),
      contentTypeOf('clip.mov'),
      contentTypeOf('notes'),
      contentTypeOf('a.xyz', 'video/mp4'),
    ]).toEqual(['image/heic', 'video/quicktime', 'application/octet-stream', 'video/mp4'])
  })
})

describe('nearestTileOf', () => {
  it('should give the tile under a touch, and the closer one for a touch in the gap', () => {
    const { tiles } = albumLayoutOf(
      [
        { width: 1, height: 1 },
        { width: 1, height: 1 },
      ],
      202,
    )
    expect([
      nearestTileOf(tiles, 10, 50),
      nearestTileOf(tiles, 150, 50),
      nearestTileOf(tiles, 100.5, 50),
      nearestTileOf(tiles, 101.5, 50),
    ]).toEqual([0, 1, 0, 1])
  })
})

describe('isPassingFailure and isShownImage', () => {
  it('should try again offline, when busy or on a server error, and give up on any other refusal', () => {
    expect(
      [
        new Error('network'),
        new ApiError(0, 'unreachable', ''),
        new ApiError(429, 'too_many', ''),
        new ApiError(503, 'storage_refused', ''),
        new ApiError(403, 'storage_refused', ''),
        new ApiError(413, 'file_too_large', ''),
      ].map(isPassingFailure),
    ).toEqual([true, true, true, true, false, false])
  })

  it('should send as photos only the images every phone and browser shows', () => {
    expect(['image/jpeg', 'image/HEIC', 'image/svg+xml', 'image/tiff'].map(isShownImage)).toEqual([
      true,
      true,
      false,
      false,
    ])
  })
})

describe('waveformOf', () => {
  it('should group peaks into bars, each its loudest, with the loudest at 255', () => {
    expect(waveformOf([0.1, 0.2, 0.4, 0.1, 0.05, 0.2], 3)).toEqual([128, 255, 128])
    expect(waveformOf([0.5, 0.25], 64)).toEqual([255, 128])
    expect(waveformOf([0, 0], 2)).toEqual([0, 0])
    expect(waveformOf([])).toEqual([])
  })

  it('should never make more bars than it is given', () => {
    expect(waveformOf(Array.from({ length: 1000 }, (_, index) => index / 1000))).toHaveLength(64)
  })
})

describe('voiceQueueOf', () => {
  it('should queue the voice notes of later messages, in order, leaving out deleted ones', () => {
    const messages = [
      { id: 'a', deleted_at: null },
      { id: 'b', deleted_at: null },
      { id: 'c', deleted_at: '2026-11-25T10:00:00.000Z' },
      { id: 'd', deleted_at: null },
    ]
    const voice = (id: string) => ({ id, kind: 'audio' })
    const attachmentsByMessage = new Map([
      ['a', [voice('a1')]],
      ['b', [{ id: 'b1', kind: 'image' }, voice('b2')]],
      ['c', [voice('c1')]],
      ['d', [voice('d1')]],
    ])
    expect(voiceQueueOf(messages, attachmentsByMessage, 'a').map((attachment) => attachment.id)).toEqual(['b2', 'd1'])
    expect(voiceQueueOf(messages, attachmentsByMessage, 'd')).toEqual([])
  })
})
