import { describe, expect, it } from 'vitest'

import { cropOf, fitOf, isBigEnough, rectOf, toImagePoint } from '../src/imageEdits.ts'

const IMAGE = { width: 4000, height: 3000 }

describe('imageEdits', () => {
  it('should fit a wide photo into a tall box, centred, and map the screen back into the photo', () => {
    const fit = fitOf(IMAGE, { width: 400, height: 800 })

    expect(fit).toEqual({ scale: 0.1, x: 0, y: 250 })
    expect(toImagePoint({ x: 200, y: 400 }, fit, IMAGE)).toEqual({ x: 2000, y: 1500 })
    // Above the photo, on the black around it, lands on its edge
    expect(toImagePoint({ x: -20, y: 100 }, fit, IMAGE)).toEqual({ x: 0, y: 0 })
  })

  it('should make the same box whichever way it was dragged, and ignore a tap', () => {
    expect(rectOf({ x: 300, y: 50 }, { x: 100, y: 250 })).toEqual({ x: 100, y: 50, width: 200, height: 200 })
    expect(isBigEnough(rectOf({ x: 10, y: 10 }, { x: 12, y: 40 }))).toBe(false)
  })

  it('should keep the last crop, or the whole photo', () => {
    const first = { x: 0, y: 0, width: 100, height: 100 }
    const second = { x: 10, y: 10, width: 50, height: 50 }

    expect(cropOf([], IMAGE)).toEqual({ x: 0, y: 0, width: 4000, height: 3000 })
    expect(
      cropOf(
        [
          { kind: 'crop', rect: first },
          { kind: 'blur', rect: first },
          { kind: 'crop', rect: second },
        ],
        IMAGE,
      ),
    ).toEqual(second)
  })
})
