// The widest a message's album is drawn, in points
export const ALBUM_WIDTH = 248
const GAP = 2

export type AlbumTile = { index: number; left: number; top: number; width: number; height: number }

/**
 * Where each photo or video of a message sits in its album, as WhatsApp lays them out: one at its own shape, kept
 * between upright and wide; two side by side; three as one large beside two; four or more as a square of four, the
 * last saying how many more there are.
 */
const albumLayoutOf = (media: { width: number | null; height: number | null }[], width = ALBUM_WIDTH) => {
  const half = (width - GAP) / 2
  const count = media.length
  if (count === 0) return { height: 0, tiles: [] as AlbumTile[], more: 0 }
  if (count === 1) {
    const [only] = media
    const ratio = only?.width && only.height ? only.height / only.width : 1
    const height = Math.round(width * Math.min(Math.max(ratio, 0.6), 1.4))
    return { height, tiles: [{ index: 0, left: 0, top: 0, width, height }], more: 0 }
  }
  if (count === 2) {
    return {
      height: half,
      tiles: [0, 1].map((index) => ({ index, left: index * (half + GAP), top: 0, width: half, height: half })),
      more: 0,
    }
  }
  if (count === 3) {
    return {
      height: width,
      tiles: [
        { index: 0, left: 0, top: 0, width: half, height: width },
        { index: 1, left: half + GAP, top: 0, width: half, height: half },
        { index: 2, left: half + GAP, top: half + GAP, width: half, height: half },
      ],
      more: 0,
    }
  }
  return {
    height: width,
    tiles: [0, 1, 2, 3].map((index) => ({
      index,
      left: (index % 2) * (half + GAP),
      top: Math.floor(index / 2) * (half + GAP),
      width: half,
      height: half,
    })),
    more: count - 4,
  }
}

/** The tile a touch at x, y falls in, or the closest to it, such as one in the gap between two. */
export const nearestTileOf = (tiles: AlbumTile[], x: number, y: number) => {
  const distanceTo = (tile: AlbumTile) =>
    Math.hypot(
      Math.max(tile.left - x, 0, x - (tile.left + tile.width)),
      Math.max(tile.top - y, 0, y - (tile.top + tile.height)),
    )
  return tiles.reduce(
    (best, tile) => (distanceTo(tile) < distanceTo(best) ? tile : best),
    tiles[0] ?? ({ index: 0 } as AlbumTile),
  ).index
}

export default albumLayoutOf
